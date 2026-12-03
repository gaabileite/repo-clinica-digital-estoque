import { Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { IDEMPOTENCY_RETENTION_MS } from '../common/idempotency/idempotency';
import { catalogTransaction } from '../common/catalog-transaction';
import { EventPublisher } from '../events/event-publisher.service';
import { PrismaService } from '../prisma/prisma.service';
import { isCivilDate } from '../stock/civil-date';
import { addToLot } from '../stock/lot-entry';
import { CreateReturnDto } from './dto/create-return.dto';

function invalid(detail: string): never {
  throw new UnprocessableEntityException({ detail });
}

@Injectable()
export class ReturnsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventPublisher,
  ) {}

  create(clinicId: string, body: CreateReturnDto, userId: string, recordKey: string, requestHash: string) {
    const code = body.code.trim();
    const returnedBy = body.returnedBy.trim();
    const newLotCode = body.newLotCode?.trim();
    const newLotExpiry = body.newLotExpiresOn;
    if (!code || !returnedBy) invalid('Informe o código do insumo e quem o devolveu.');
    if (!/^\d{1,11}(\.\d{1,3})?$/.test(body.quantity)) invalid('Informe uma quantidade com até três casas decimais.');
    const quantity = new Prisma.Decimal(body.quantity);
    if (quantity.lte(0)) invalid('A quantidade devolvida deve ser positiva.');
    // O destino é um lote existente (só lotId) ou um lote novo (código e validade que existe no calendário, sem lotId).
    const toExistingLot = Boolean(body.lotId) && !newLotCode && !newLotExpiry;
    const toNewLot = !body.lotId && Boolean(newLotCode) && newLotExpiry !== undefined && isCivilDate(newLotExpiry);
    if (!toExistingLot && !toNewLot) invalid('Informe um lote existente ou o código e a validade de um lote novo.');
    return catalogTransaction(this.prisma, clinicId, async (tx) => {
      const previous = await tx.idempotencyRecord.findUnique({ where: { key: recordKey } });
      if (previous && Date.now() - previous.createdAt.getTime() <= IDEMPOTENCY_RETENTION_MS) {
        if (previous.requestHash !== requestHash) {
          throw new UnprocessableEntityException({
            code: 'IDEMPOTENCY_CONFLICT',
            detail: 'A chave de idempotência já foi usada com dados diferentes.',
          });
        }
        return (previous.response as Prisma.JsonObject).body;
      }
      if (previous) await tx.idempotencyRecord.delete({ where: { key: recordKey } });
      const item = await tx.item.findFirst({ where: { clinicId, code: { equals: code, mode: 'insensitive' } } });
      if (!item) throw new NotFoundException({ detail: 'Insumo não encontrado.' });
      if (!item.active) invalid('Insumos inativos não recebem movimentações.');

      // Lote escolhido (soma nele) ou lote novo pelo código, com a mesma regra da entrada (validade única por código).
      let lotId: string;
      if (body.lotId) {
        const chosen = await tx.lot.findFirst({
          where: { clinicId, itemId: item.id, id: body.lotId },
          select: { id: true },
        });
        if (!chosen) throw new NotFoundException({ detail: 'Lote não encontrado para este insumo.' });
        await tx.lot.update({ where: { id: chosen.id }, data: { quantity: { increment: quantity } } });
        lotId = chosen.id;
      } else {
        const entry = {
          clinicId,
          itemId: item.id,
          lotCode: newLotCode as string,
          expiresOn: newLotExpiry as string,
          quantity,
        };
        ({ lotId } = await addToLot(tx, entry, 'newLotExpiresOn'));
      }
      const lot = await tx.lot.findUniqueOrThrow({ where: { id: lotId } });
      const movement = await tx.movement.create({
        data: {
          clinicId,
          itemId: item.id,
          lotId: lot.id,
          lotCode: lot.lotCode,
          expiresOn: lot.expiresOn,
          kind: 'RETURN',
          quantity,
          returnedBy,
          userId,
          reason: body.note?.trim() || null,
        },
      });
      const response = {
        id: movement.id,
        itemId: item.id,
        lotId: lot.id,
        kind: movement.kind,
        quantity: quantity.toString(),
        lotQuantity: lot.quantity.toString(),
        returnedBy,
        occurredAt: movement.occurredAt.toISOString(),
      };
      await tx.auditEntry.create({
        data: { clinicId, userId, action: 'create', entity: 'movement', entityId: movement.id, after: response },
      });
      await this.events.publish(
        'stock.movement.recorded',
        `${clinicId}:${item.id}`,
        { ...response, movementId: movement.id, clinicId, userId, kind: 'return' },
        { clinicId, tx },
      );
      // O interceptor usa o mesmo registro. Gravá-lo sob o lock evita repetir a movimentação concorrente.
      await tx.idempotencyRecord.create({
        data: { key: recordKey, requestHash, response: { status: 201, body: response } },
      });
      return response;
    });
  }
}
