import { ConflictException, Inject, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { Prisma, type ReceiptOrigin as DbReceiptOrigin } from '@prisma/client';
import type { AuthContext } from '../access/auth-context';
import { catalogTransaction } from '../common/catalog-transaction';
import { notImplemented } from '../common/not-implemented';
import { IDEMPOTENCY_RETENTION_MS, storageKey } from '../common/idempotency/idempotency';
import { translateLedgerConflict } from '../common/idempotency/ledger-conflict';
import { dec, toQuantityString } from '../domain';
import { EventPublisher } from '../events/event-publisher.service';
import { REQUESTS_ADAPTER, type RequestsAdapter } from '../integrations/requests/requests.adapter';
import { PrismaService } from '../prisma/prisma.service';
import { civilToDateColumn as civilDate, civilToday, civilToIso, dateColumnToCivil } from '../stock/civil-date';
import { CreateReceiptDto, type ReceiptOrigin } from './dto/create-receipt.dto';
import type { ReceiptDto, ReceiptLineResultDto } from './dto/receipt-response.dto';
import { addToLot, lockExistingLots } from '../stock/lot-entry';
import { validateReceiptHeader, validateReceiptLine, type FieldErrors } from './receipt-rules';

const toDbOrigin = (origin: ReceiptOrigin): DbReceiptOrigin =>
  origin.toUpperCase().replace(/-/g, '_') as DbReceiptOrigin;
export const fromDbOrigin = (origin: DbReceiptOrigin): ReceiptOrigin =>
  origin.toLowerCase().replace(/_/g, '-') as ReceiptOrigin;

/** Linha da nota com o insumo encontrado e o lote já validado. */
interface ResolvedLine {
  line: CreateReceiptDto['lines'][number];
  item: { id: string; code: string; name: string; unit: string };
  lotCode: string;
  expiresOn: string | null;
}

const invalid = (code: string, detail: string, errors: FieldErrors) =>
  new UnprocessableEntityException({ code, detail, errors });

@Injectable()
export class ReceiptsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventPublisher,
    @Inject(REQUESTS_ADAPTER) private readonly requests: RequestsAdapter,
  ) {}

  /**
   * E-27 (E5-H1, RF-18): registra a entrada por origem, emite a nota de recebimento e soma o saldo nos lotes.
   * Numa transação: valida o cabeçalho e as linhas, cria o lote que não existe (ou soma no existente), grava um
   * lançamento de entrada por linha no livro, a nota numerada (NR-0001, sequencial por clínica) e os eventos.
   * A data do pedido, quando há, alimenta o tempo de reposição medido (RN-03).
   */
  async create(
    clinicId: string,
    auth: AuthContext,
    idempotencyKey: string,
    body: CreateReceiptDto,
  ): Promise<ReceiptDto> {
    const today = civilToIso(civilToday());
    const ledgerKey = storageKey(auth.userId, idempotencyKey);

    let requestedOn: string | undefined;
    if (body.requestId) {
      const request = await this.requests.getRequest(body.requestId);
      if (!request || request.clinicId !== clinicId) {
        throw new NotFoundException({ code: 'NOT_FOUND', detail: 'Requisição não encontrada para esta clínica.' });
      }
      requestedOn = request.requestedOn;
    }

    const header = validateReceiptHeader({ ...body, requestedOn }, today);
    if (!header.ok) throw invalid(header.code, header.detail, header.errors);

    try {
      // catalogTransaction trava a clínica: as entradas dela andam uma por vez (número da nota e criação de lotes).
      return await catalogTransaction(this.prisma, clinicId, async (tx) => {
        const resolved = await this.resolveLines(tx, clinicId, body.lines);
        // Mesma ordem de trava da retirada, antes de somar nos lotes: as duas nunca se esperam em ciclo.
        await lockExistingLots(
          tx,
          clinicId,
          resolved.map(({ item, lotCode }) => ({ itemId: item.id, lotCode })),
        );

        const clinic = await tx.clinic.update({
          where: { id: clinicId },
          data: { receiptSeq: { increment: 1 } },
          select: { receiptSeq: true },
        });
        const receipt = await tx.receipt.create({
          data: {
            number: `NR-${String(clinic.receiptSeq).padStart(4, '0')}`,
            clinicId,
            origin: toDbOrigin(body.origin),
            originClinicId: body.origin === 'other-clinic' ? (body.originClinicId ?? null) : null,
            description: body.description?.trim() || null,
            donorLetterFileId: body.donorLetterFileId?.trim() || null,
            proofFileId: body.proofFileId?.trim() || null,
            orderedOn: header.header.orderedOn ? civilDate(header.header.orderedOn) : null,
            receivedOn: civilDate(header.header.receivedOn),
            userId: auth.userId,
          },
        });

        const lines: ReceiptLineResultDto[] = [];
        for (const [index, resolvedLine] of resolved.entries()) {
          const entryKey = `${ledgerKey}#${index}`;
          lines.push(
            await this.recordLine(
              tx,
              { clinicId, receiptId: receipt.id, userId: auth.userId, origin: body.origin },
              index,
              resolvedLine,
              entryKey,
            ),
          );
        }
        const touched = new Set(lines.map((line) => line.item.id));

        // Saldo total de cada insumo depois de todas as linhas.
        const lotTotals = await tx.lot.groupBy({
          by: ['itemId'],
          where: { clinicId, itemId: { in: [...touched] } },
          _sum: { quantity: true },
        });
        const balances = new Map(lotTotals.map((t) => [t.itemId, dec(t._sum.quantity ?? 0)]));
        for (const line of lines) line.balance = toQuantityString(balances.get(line.item.id) ?? dec(0));

        await this.events.publish(
          'stock.receipt.completed',
          `${clinicId}:${receipt.id}`,
          {
            receiptId: receipt.id,
            number: receipt.number,
            clinicId,
            origin: body.origin,
            orderedOn: header.header.orderedOn,
            receivedOn: header.header.receivedOn,
            lines: lines.map((l) => ({ itemId: l.item.id, lotId: l.lotId, quantity: l.receivedQuantity })),
          },
          { clinicId, tx },
        );

        return {
          id: receipt.id,
          number: receipt.number,
          origin: fromDbOrigin(receipt.origin),
          originClinicId: receipt.originClinicId,
          description: receipt.description,
          donorLetterFileId: receipt.donorLetterFileId,
          proofFileId: receipt.proofFileId,
          orderedOn: dateColumnToCivil(receipt.orderedOn),
          receivedOn: header.header.receivedOn,
          userId: receipt.userId,
          createdAt: receipt.createdAt.toISOString(),
          lines,
        };
      });
    } catch (error) {
      throw translateLedgerConflict(error, 'uma entrada');
    }
  }
  /**
   * Acha o insumo de cada linha (pelo código, sem diferença de maiúsculas) e valida lote e validade. Insumo que não
   * existe é 404 e inativo é 422, na primeira linha em que aparecer; as falhas de lote voltam juntas, por linha.
   */
  private async resolveLines(tx: Prisma.TransactionClient, clinicId: string, bodyLines: CreateReceiptDto['lines']) {
    const codes = [...new Set(bodyLines.map((l) => l.code.trim().toUpperCase()))];
    const items = await tx.item.findMany({
      where: { clinicId, code: { in: codes, mode: 'insensitive' } },
      select: { id: true, code: true, name: true, unit: true, active: true, tracksLotAndExpiry: true },
    });
    const byCode = new Map(items.map((i) => [i.code.toUpperCase(), i]));

    const errors: FieldErrors = {};
    const resolved: ResolvedLine[] = [];
    for (const [index, line] of bodyLines.entries()) {
      const item = byCode.get(line.code.trim().toUpperCase());
      if (!item) {
        throw new NotFoundException({
          code: 'STOCK_CODE_NOT_FOUND',
          detail: `Não há insumo com o código ${line.code} nesta clínica (linha ${index + 1}).`,
        });
      }
      if (!item.active) {
        throw new UnprocessableEntityException({
          code: 'STOCK_ITEM_INACTIVE',
          detail: `O insumo ${item.code} está inativo (linha ${index + 1}).`,
        });
      }
      const lot = validateReceiptLine(
        { tracksLotAndExpiry: item.tracksLotAndExpiry, lotCode: line.lotCode, expiresOn: line.expiresOn },
        `lines[${index}]`,
      );
      if (lot.ok) resolved.push({ line, item, lotCode: lot.lotCode, expiresOn: lot.expiresOn });
      else Object.assign(errors, lot.errors);
    }
    if (Object.keys(errors).length > 0) {
      throw invalid('STOCK_LOT_REQUIRED', 'Insumo com controle de lote exige lote e validade em cada linha.', errors);
    }
    return resolved;
  }

  /**
   * Grava uma linha da nota: soma no lote (ou o cria), a linha, o lançamento de entrada com o contador do lote (a
   * prova usada pelo estorno da nota, E-31) e o evento. O lote fica travado pelo update/create até o commit.
   */
  private async recordLine(
    tx: Prisma.TransactionClient,
    ctx: { clinicId: string; receiptId: string; userId: string; origin: ReceiptOrigin },
    index: number,
    { line, item, lotCode, expiresOn }: ResolvedLine,
    entryKey: string,
  ): Promise<ReceiptLineResultDto> {
    const { clinicId, receiptId, userId } = ctx;
    const quantity = dec(line.receivedQuantity);
    const expiresOnColumn = expiresOn ? civilDate(expiresOn) : null;

    // Mesmo lote do insumo: soma no existente (a validade tem que bater); senão cria.
    const { lotId, created: lotCreated } = await addToLot(
      tx,
      { clinicId, itemId: item.id, lotCode, expiresOn, quantity },
      `lines[${index}].expiresOn`,
    );
    const receiptLine = await tx.receiptLine.create({
      data: {
        receiptId,
        itemId: item.id,
        receivedQuantity: quantity.toFixed(3),
        lotCode,
        expiresOn: expiresOnColumn,
        lotId,
      },
    });

    // Lote e validade ficam copiados no lançamento (RNF-14).
    const priorCount = await tx.movement.count({ where: { lotId } });
    const movement = await tx.movement.create({
      data: {
        clinicId,
        itemId: item.id,
        lotId,
        lotCode,
        expiresOn: expiresOnColumn,
        kind: 'ENTRY',
        receiptId,
        lotMovementCount: priorCount + 1,
        quantity: quantity.toFixed(3),
        userId,
        origin: ctx.origin,
        idempotencyKey: entryKey,
      },
      select: { id: true, occurredAt: true },
    });
    await this.events.publish(
      'stock.movement.recorded',
      `${clinicId}:${item.id}`,
      {
        movementId: movement.id,
        clinicId,
        itemId: item.id,
        lotId,
        kind: 'entry',
        quantity: quantity.toFixed(3),
        receiptId,
        userId,
        occurredAt: movement.occurredAt.toISOString(),
      },
      { clinicId, tx },
    );
    return {
      id: receiptLine.id,
      item: { id: item.id, code: item.code, name: item.name, unit: item.unit },
      receivedQuantity: toQuantityString(quantity),
      lotCode,
      expiresOn,
      lotId,
      lotCreated,
      movementId: movement.id,
      balance: '0.000',
    };
  }

  document(_clinicId: string, _receiptId: string): Promise<never> {
    return notImplemented('E-30', 'PDF da nota (URL assinada do módulo de Arquivos)');
  }
  /**
   * E-31 (E5-H4): estorna a nota inteira. Só passa se nenhum lote da nota teve movimentação depois da entrada
   * (o contador `lotMovementCount` gravado na entrada é a prova); senão, 409 STOCK_RECEIPT_LOT_MOVED.
   * Grava um lançamento de estorno por linha, marca a nota, audita e publica os eventos na mesma transação.
   */
  async reverse(
    clinicId: string,
    receiptId: string,
    userId: string,
    recordKey: string,
    hash: string,
    justification: string,
  ) {
    const reason = justification.trim();
    if (!reason) {
      throw new UnprocessableEntityException({
        code: 'STOCK_JUSTIFICATION_REQUIRED',
        detail: 'Informe o motivo do estorno.',
      });
    }

    return catalogTransaction(this.prisma, clinicId, async (tx) => {
      // Idempotência sob a trava da clínica: um reenvio simultâneo com a mesma chave não estorna duas vezes.
      const previous = await tx.idempotencyRecord.findUnique({ where: { key: recordKey } });
      const previousIsValid = previous && Date.now() - previous.createdAt.getTime() <= IDEMPOTENCY_RETENTION_MS;
      if (previousIsValid) {
        if (previous.requestHash !== hash) {
          throw new UnprocessableEntityException({
            code: 'IDEMPOTENCY_CONFLICT',
            detail: 'Chave já usada com outro conteúdo.',
          });
        }
        return;
      }
      if (previous) await tx.idempotencyRecord.delete({ where: { key: recordKey } });

      const receipt = await tx.receipt.findFirst({ where: { id: receiptId, clinicId }, include: { lines: true } });
      if (!receipt) throw new NotFoundException({ code: 'NOT_FOUND', detail: 'Nota não encontrada nesta clínica.' });
      if (receipt.reversedAt)
        throw new ConflictException({ code: 'STOCK_REVERSAL_NOT_ALLOWED', detail: 'Nota já estornada.' });

      const lotMoved = () =>
        new ConflictException({
          code: 'STOCK_RECEIPT_LOT_MOVED',
          detail: 'Não foi possível confirmar que todos os lotes da nota estão intactos.',
        });

      // Um lançamento de entrada por linha da nota, cada um com o lote e o contador do lote na hora da entrada.
      const entryRows = await tx.movement.findMany({
        where: { receiptId, clinicId, kind: 'ENTRY' },
        orderBy: { id: 'asc' },
      });
      if (entryRows.length === 0 || entryRows.length !== receipt.lines.length) throw lotMoved();
      const entries = entryRows.map((entry) => {
        if (!entry.lotId || entry.lotMovementCount === null) throw lotMoved();
        return { ...entry, lotId: entry.lotId, lotMovementCount: entry.lotMovementCount };
      });

      // Quantos lançamentos cada lote tinha depois da última entrada desta nota (duas linhas podem usar o mesmo lote).
      const expectedCountByLot = new Map<string, number>();
      for (const entry of entries) {
        const current = expectedCountByLot.get(entry.lotId) ?? 0;
        expectedCountByLot.set(entry.lotId, Math.max(current, entry.lotMovementCount));
      }
      const lotIds = [...expectedCountByLot.keys()];

      // Mesma ordem de trava da retirada (validade e depois id), para que as duas nunca se esperem em ciclo.
      const lockedLots = await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
        SELECT id FROM lots
        WHERE "clinicId" = ${clinicId}::uuid AND id IN (${Prisma.join(lotIds.map((id) => Prisma.sql`${id}::uuid`))})
        ORDER BY "expiresOn" ASC NULLS LAST, id
        FOR UPDATE
      `);
      if (lockedLots.length !== lotIds.length) throw lotMoved();

      // Com os lotes travados, qualquer lançamento além do contador da entrada significa lote movimentado.
      const currentCounts = await tx.movement.groupBy({
        by: ['lotId'],
        where: { lotId: { in: lotIds } },
        _count: { _all: true },
      });
      const someLotMoved = currentCounts.some(
        (row) => row.lotId === null || row._count._all !== expectedCountByLot.get(row.lotId),
      );
      if (someLotMoved) throw lotMoved();

      for (const entry of entries) {
        const decremented = await tx.lot.updateMany({
          where: { id: entry.lotId, clinicId, quantity: { gte: entry.quantity } },
          data: { quantity: { decrement: entry.quantity } },
        });
        if (decremented.count === 0) throw lotMoved();

        // Lote e validade ficam copiados no lançamento (RNF-14).
        const reversal = await tx.movement.create({
          data: {
            clinicId,
            itemId: entry.itemId,
            lotId: entry.lotId,
            lotCode: entry.lotCode,
            expiresOn: entry.expiresOn,
            kind: 'REVERSAL',
            quantity: entry.quantity.negated(),
            reason,
            userId,
            origin: 'manual',
            reversalOfId: entry.id,
          },
        });
        await this.events.publish(
          'stock.movement.recorded',
          `${clinicId}:${entry.itemId}`,
          {
            clinicId,
            receiptId,
            movementId: reversal.id,
            itemId: entry.itemId,
            lotId: entry.lotId,
            kind: 'reversal',
            quantity: toQuantityString(reversal.quantity),
            reversalOfId: entry.id,
            userId,
            occurredAt: reversal.occurredAt.toISOString(),
          },
          { clinicId, tx },
        );
      }

      const reversedAt = new Date();
      await tx.receipt.update({ where: { id: receiptId }, data: { reversedAt, reversalReason: reason } });
      const after = {
        receiptId,
        clinicId,
        number: receipt.number,
        userId,
        justification: reason,
        reversedAt: reversedAt.toISOString(),
      };
      await tx.auditEntry.create({
        data: { clinicId, userId, action: 'reverse', entity: 'receipt', entityId: receiptId, after },
      });
      await this.events.publish('stock.receipt.reversed', `${clinicId}:${receiptId}`, after, { clinicId, tx });
      // A mesma chave que o interceptor usa: gravada aqui, sob a trava, ela vale também para o reenvio simultâneo.
      await tx.idempotencyRecord.create({
        data: { key: recordKey, requestHash: hash, response: { status: 201, body: null } },
      });
    });
  }
}
