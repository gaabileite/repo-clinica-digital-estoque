import { UnprocessableEntityException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Decimal } from '../domain';
import { civilToDateColumn, dateColumnToCivil } from './civil-date';

export interface LotEntry {
  clinicId: string;
  itemId: string;
  lotCode: string;
  /** Data civil `AAAA-MM-DD`, ou nula para insumo sem controle de validade. */
  expiresOn: string | null;
  quantity: Decimal;
}

/**
 * Soma a quantidade no lote do insumo com este código, ou cria o lote. Regra única da entrada (E-27), da
 * incorporação de recebimento incorreto (E-37) e da devolução a um lote novo (E-24): um código de lote tem uma
 * validade só, então um lote existente com outra validade é recusado com 422 STOCK_LOT_EXPIRY_MISMATCH.
 * `errorField` é o campo do corpo que recebe a mensagem (ex.: `lines[2].expiresOn`).
 * Quem chama precisa estar sob a trava da clínica, para duas entradas não criarem o mesmo lote ao mesmo tempo.
 */
export async function addToLot(
  tx: Prisma.TransactionClient,
  entry: LotEntry,
  errorField: string,
): Promise<{ lotId: string; created: boolean }> {
  const { clinicId, itemId, lotCode, expiresOn, quantity } = entry;
  const existing = await tx.lot.findFirst({ where: { clinicId, itemId, lotCode } });

  if (!existing) {
    const created = await tx.lot.create({
      data: {
        clinicId,
        itemId,
        lotCode,
        expiresOn: expiresOn ? civilToDateColumn(expiresOn) : null,
        quantity: quantity.toFixed(3),
      },
      select: { id: true },
    });
    return { lotId: created.id, created: true };
  }

  const existingExpiry = dateColumnToCivil(existing.expiresOn);
  if (existingExpiry !== expiresOn) {
    const shown = existingExpiry ?? 'sem validade';
    throw new UnprocessableEntityException({
      code: 'STOCK_LOT_EXPIRY_MISMATCH',
      detail: `O lote ${lotCode} já existe com outra validade (${shown}).`,
      errors: { [errorField]: [`O lote ${lotCode} já existe com a validade ${shown}. Use outro código de lote.`] },
    });
  }
  await tx.lot.update({ where: { id: existing.id }, data: { quantity: { increment: quantity.toFixed(3) } } });
  return { lotId: existing.id, created: false };
}

/**
 * Trava, antes de somar, os lotes já existentes que uma entrada de várias linhas vai tocar, na mesma ordem da
 * retirada e do estorno de nota (validade, sem validade por último, e depois id). Sem isso a entrada travava na
 * ordem das linhas da nota: com dois lotes do mesmo insumo em ordem contrária à de validade, entrada e retirada
 * podiam segurar um lote cada e esperar o outro (deadlock, erro 500). Lotes que ainda não existem não precisam de
 * trava: a retirada não os enxerga, e a trava da clínica impede duas entradas de criá-los ao mesmo tempo.
 */
export async function lockExistingLots(
  tx: Prisma.TransactionClient,
  clinicId: string,
  entries: Array<{ itemId: string; lotCode: string }>,
): Promise<void> {
  if (entries.length === 0) return;
  const pairs = Prisma.join(entries.map((e) => Prisma.sql`(${e.itemId}::uuid, ${e.lotCode})`));
  await tx.$queryRaw(Prisma.sql`
    SELECT id FROM lots
    WHERE "clinicId" = ${clinicId}::uuid AND ("itemId", "lotCode") IN (${pairs})
    ORDER BY "expiresOn" ASC NULLS LAST, id
    FOR UPDATE
  `);
}
