import { ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import type { AuthContext } from '../access/auth-context';
import { assertClinicActive } from '../common/catalog-transaction';
import { storageKey } from '../common/idempotency/idempotency';
import { translateLedgerConflict } from '../common/idempotency/ledger-conflict';
import { dec, toQuantityString } from '../domain';
import { EventPublisher } from '../events/event-publisher.service';
import { PrismaService } from '../prisma/prisma.service';
import type { AdjustmentDto } from './dto/adjustment.dto';
import type { CreateAdjustmentDto } from './dto/create-adjustment.dto';

@Injectable()
export class InventoryAdjustmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventPublisher,
  ) {}

  /**
   * E-26 (RF-17): ajusta o saldo de um lote para a quantidade contada.
   * A diferença vai para o livro como lançamento INVENTORY_ADJUSTMENT, na mesma transação.
   */
  async create(
    clinicId: string,
    lotId: string,
    auth: AuthContext,
    idempotencyHeader: string,
    body: CreateAdjustmentDto,
  ): Promise<AdjustmentDto> {
    const justification = body.justification?.trim();
    if (!justification) {
      throw new UnprocessableEntityException({
        code: 'STOCK_JUSTIFICATION_REQUIRED',
        detail: 'Informe a justificativa do ajuste de inventário.',
      });
    }
    const counted = dec(body.countedQuantity);
    // Mesma convenção do interceptor: a chave é do usuário. É também o que o livro grava.
    const idempotencyKey = storageKey(auth.userId, idempotencyHeader.trim());

    try {
      return await this.prisma.$transaction(async (tx) => {
        await assertClinicActive(tx, clinicId);
        // Busca por id E clínica: lote de outra clínica simplesmente "não existe" aqui (RN-13).
        const lot = await tx.lot.findFirst({
          where: { id: lotId, clinicId },
          include: { item: { select: { active: true } } },
        });
        if (!lot) throw new NotFoundException({ code: 'NOT_FOUND', detail: 'Lote não encontrado nesta clínica.' });
        if (!lot.item.active) {
          throw new UnprocessableEntityException({
            code: 'STOCK_ITEM_INACTIVE',
            detail: 'O insumo está inativo e não recebe movimentação.',
          });
        }

        const previous = dec(lot.quantity);
        const difference = counted.minus(previous);
        const result = {
          lotId: lot.id,
          itemId: lot.itemId,
          previousQuantity: toQuantityString(previous),
          countedQuantity: toQuantityString(counted),
          difference: toQuantityString(difference),
        };
        // O livro recusa lançamento zero, e não há o que ajustar.
        if (difference.isZero()) return { movementId: null, ...result };

        // Concorrência otimista: a atualização só vale se ninguém mudou o saldo desde a leitura.
        const updated = await tx.lot.updateMany({
          where: { id: lot.id, clinicId, quantity: lot.quantity },
          data: { quantity: toQuantityString(counted) },
        });
        if (updated.count === 0) {
          throw new ConflictException({
            code: 'STOCK_LOT_CHANGED',
            detail: 'O saldo do lote mudou durante o ajuste. Confira a contagem e tente de novo.',
          });
        }

        // Lote e validade ficam copiados no lançamento (RNF-14).
        const movement = await tx.movement.create({
          data: {
            clinicId,
            itemId: lot.itemId,
            lotId: lot.id,
            lotCode: lot.lotCode,
            expiresOn: lot.expiresOn,
            kind: 'INVENTORY_ADJUSTMENT',
            quantity: toQuantityString(difference),
            reason: justification,
            userId: auth.userId,
            idempotencyKey,
          },
          select: { id: true, occurredAt: true },
        });

        // P-02: todo lançamento do livro é publicado, na mesma transação (padrão outbox).
        await this.events.publish(
          'stock.movement.recorded',
          `${clinicId}:${lot.itemId}`,
          {
            movementId: movement.id,
            clinicId,
            itemId: lot.itemId,
            lotId: lot.id,
            kind: 'INVENTORY_ADJUSTMENT',
            quantity: toQuantityString(difference),
            userId: auth.userId,
            occurredAt: movement.occurredAt.toISOString(),
          },
          { clinicId, tx },
        );

        return { movementId: movement.id, ...result };
      });
    } catch (error) {
      throw translateLedgerConflict(error, 'um ajuste');
    }
  }
}
