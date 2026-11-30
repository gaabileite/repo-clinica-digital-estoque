import { ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

type ClinicReader = Pick<Prisma.TransactionClient, 'clinic' | '$queryRaw'>;

/**
 * Confere que a clínica existe e está ativa: clínica inativa não recebe movimentação (entrada, saída, ajuste,
 * estorno ou baixa). Com `lock`, trava a linha da clínica com `FOR NO KEY UPDATE`, o que serializa as
 * transações do catálogo da clínica. Sem `lock`, só lê: as saídas não podem pedir essa trava, senão voltam
 * a disputar a linha da clínica com as entradas (ver `catalogTransaction`).
 */
export async function assertClinicActive(
  tx: ClinicReader,
  clinicId: string,
  { lock = false }: { lock?: boolean } = {},
): Promise<void> {
  const clinic = lock
    ? (
        await tx.$queryRaw<
          Array<{ active: boolean }>
        >`SELECT active FROM clinics WHERE id = ${clinicId}::uuid FOR NO KEY UPDATE`
      )[0]
    : await tx.clinic.findUnique({ where: { id: clinicId }, select: { active: true } });
  if (!clinic) throw new NotFoundException({ code: 'NOT_FOUND', detail: 'Clínica não encontrada.' });
  if (!clinic.active) {
    throw new ConflictException({
      code: 'CLINIC_INACTIVE',
      detail: 'A clínica está inativa.',
    });
  }
}

/**
 * Serializa as alterações do catálogo da clínica, incluindo sequência e auditoria.
 * A trava é `FOR NO KEY UPDATE`: ela exclui outras transações do catálogo (que pedem a mesma trava), mas não
 * bloqueia a trava compartilhada que a chave estrangeira de `movements` pede na linha da clínica. Com
 * `FOR UPDATE`, uma retirada concorrente no mesmo lote entrava em deadlock com a entrada, a devolução ou o estorno.
 */
export function catalogTransaction<T>(
  prisma: PrismaService,
  clinicId: string,
  change: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  return prisma.$transaction(async (tx) => {
    await assertClinicActive(tx, clinicId, { lock: true });
    return change(tx);
  });
}
