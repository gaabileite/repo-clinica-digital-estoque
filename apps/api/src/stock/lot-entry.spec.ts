import type { Prisma } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import { dec } from '../domain';
import { addToLot } from './lot-entry';

const entry = { clinicId: 'c1', itemId: 'i1', lotCode: 'L-1', expiresOn: '2027-03-01', quantity: dec('2.5') };

function fakeTx(existing: { id: string; expiresOn: Date | null } | null) {
  const lot = {
    findFirst: vi.fn().mockResolvedValue(existing),
    create: vi.fn().mockResolvedValue({ id: 'novo' }),
    update: vi.fn().mockResolvedValue({}),
  };
  return { tx: { lot } as unknown as Prisma.TransactionClient, lot };
}

describe('addToLot', () => {
  it('cria o lote quando o código ainda não existe no insumo', async () => {
    const { tx, lot } = fakeTx(null);
    await expect(addToLot(tx, entry, 'expiresOn')).resolves.toEqual({ lotId: 'novo', created: true });
    expect(lot.findFirst).toHaveBeenCalledWith({ where: { clinicId: 'c1', itemId: 'i1', lotCode: 'L-1' } });
    expect(lot.create).toHaveBeenCalledWith({
      data: {
        clinicId: 'c1',
        itemId: 'i1',
        lotCode: 'L-1',
        expiresOn: new Date('2027-03-01T00:00:00.000Z'),
        quantity: '2.500',
      },
      select: { id: true },
    });
  });

  it('soma no lote existente com a mesma validade', async () => {
    const { tx, lot } = fakeTx({ id: 'velho', expiresOn: new Date('2027-03-01T00:00:00.000Z') });
    await expect(addToLot(tx, entry, 'expiresOn')).resolves.toEqual({ lotId: 'velho', created: false });
    expect(lot.update).toHaveBeenCalledWith({ where: { id: 'velho' }, data: { quantity: { increment: '2.500' } } });
    expect(lot.create).not.toHaveBeenCalled();
  });

  it('soma no lote "-" de insumo sem validade', async () => {
    const { tx } = fakeTx({ id: 'sem', expiresOn: null });
    await expect(addToLot(tx, { ...entry, lotCode: '-', expiresOn: null }, 'expiresOn')).resolves.toMatchObject({
      lotId: 'sem',
    });
  });

  it('recusa lote existente com outra validade (422), com a mensagem no campo indicado, e não grava nada', async () => {
    const { tx, lot } = fakeTx({ id: 'velho', expiresOn: new Date('2027-01-01T00:00:00.000Z') });
    await expect(addToLot(tx, entry, 'lines[2].expiresOn')).rejects.toMatchObject({
      status: 422,
      response: {
        code: 'STOCK_LOT_EXPIRY_MISMATCH',
        errors: { 'lines[2].expiresOn': [expect.stringContaining('2027-01-01')] },
      },
    });
    expect(lot.update).not.toHaveBeenCalled();
    expect(lot.create).not.toHaveBeenCalled();
  });
});
