import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import { isUniqueViolation, translateLedgerConflict } from './ledger-conflict';

const p2002 = (target?: unknown) =>
  new Prisma.PrismaClientKnownRequestError('duplicate', {
    code: 'P2002',
    clientVersion: '5.22.0',
    meta: target === undefined ? undefined : { target },
  });

describe('ledger conflict', () => {
  it('recognizes the unique violation, optionally by field', () => {
    expect(isUniqueViolation(p2002())).toBe(true);
    expect(isUniqueViolation(p2002(['reversalOfId']), 'reversalOfId')).toBe(true);
    expect(isUniqueViolation(p2002('movements_reversalOfId_key'), 'reversalOfId')).toBe(true);
    expect(isUniqueViolation(p2002(['clinicId', 'idempotencyKey']), 'reversalOfId')).toBe(false);
    expect(isUniqueViolation(new Error('P2002'))).toBe(false);
  });

  it('turns it into 409 IDEMPOTENCY_IN_PROGRESS and lets anything else through', () => {
    const translated = translateLedgerConflict(p2002(), 'uma retirada');
    expect(translated).toBeInstanceOf(ConflictException);
    expect((translated as ConflictException).getResponse()).toMatchObject({
      code: 'IDEMPOTENCY_IN_PROGRESS',
      detail: expect.stringContaining('Já existe uma retirada com esta Idempotency-Key'),
    });
    const other = new Error('db down');
    expect(translateLedgerConflict(other, 'uma retirada')).toBe(other);
  });
});
