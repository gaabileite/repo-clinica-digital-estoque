import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

/** Violação de chave única do Prisma (P2002). Com `field`, só quando a restrição envolve esse campo. */
export function isUniqueViolation(error: unknown, field?: string): error is Prisma.PrismaClientKnownRequestError {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') return false;
  if (!field) return true;
  return String((error.meta as { target?: unknown } | undefined)?.target ?? '').includes(field);
}

/**
 * A Idempotency-Key já está no livro de movimentações (única por clínica): reenvio simultâneo, ou chave
 * reaproveitada depois das 72 h. Converte a violação de chave única em 409 `IDEMPOTENCY_IN_PROGRESS`
 * (contrato, seção 7); qualquer outro erro volta como veio.
 */
export function translateLedgerConflict(error: unknown, operation: string): unknown {
  if (!isUniqueViolation(error)) return error;
  return new ConflictException({
    code: 'IDEMPOTENCY_IN_PROGRESS',
    detail: `Já existe ${operation} com esta Idempotency-Key. Se ela ainda está em andamento, aguarde; senão, use uma chave nova.`,
  });
}
