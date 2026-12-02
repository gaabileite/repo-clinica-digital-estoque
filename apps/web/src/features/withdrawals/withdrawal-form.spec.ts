import { describe, expect, it } from 'vitest';
import { buildWithdrawalBody, canSubmitWithdrawal, requirementsOf, type WithdrawalDraft } from './withdrawal-form';

const draft = (over: Partial<WithdrawalDraft> = {}): WithdrawalDraft => ({
  code: 'INS-0001',
  quantity: '2',
  kind: 'consumption',
  lotId: '',
  recipient: '',
  reason: '',
  ...over,
});
const ok = { itemActive: true, availabilityConfirmed: true, usableLotIds: ['l1'] };

describe('formulário de saída', () => {
  it('empréstimo e doação exigem destinatário; descarte por avaria exige motivo', () => {
    expect(requirementsOf('loan')).toEqual({ recipient: true, reason: false });
    expect(requirementsOf('donation')).toEqual({ recipient: true, reason: false });
    expect(requirementsOf('damage-discard')).toEqual({ recipient: false, reason: true });
    expect(requirementsOf('consumption')).toEqual({ recipient: false, reason: false });
  });

  it('confirma só com insumo ativo, quantidade válida e disponibilidade confirmada', () => {
    expect(canSubmitWithdrawal(draft(), ok)).toBe(true);
    expect(canSubmitWithdrawal(draft(), { ...ok, itemActive: false })).toBe(false);
    expect(canSubmitWithdrawal(draft(), { ...ok, availabilityConfirmed: false })).toBe(false);
    expect(canSubmitWithdrawal(draft({ quantity: '0' }), ok)).toBe(false);
  });

  it('recusa lote que não está entre os utilizáveis e campos exigidos em branco', () => {
    expect(canSubmitWithdrawal(draft({ lotId: 'vencido' }), ok)).toBe(false);
    expect(canSubmitWithdrawal(draft({ lotId: 'l1' }), ok)).toBe(true);
    expect(canSubmitWithdrawal(draft({ kind: 'loan', recipient: '  ' }), ok)).toBe(false);
    expect(canSubmitWithdrawal(draft({ kind: 'damage-discard', reason: 'caiu' }), ok)).toBe(true);
  });

  it('o corpo leva só o que vale para o tipo, sem espaços nas pontas', () => {
    expect(buildWithdrawalBody(draft({ kind: 'loan', recipient: ' Clínica B ', reason: 'sobra' }), 'INS-0001')).toEqual(
      {
        code: 'INS-0001',
        quantity: '2',
        kind: 'loan',
        recipient: 'Clínica B',
      },
    );
    expect(buildWithdrawalBody(draft({ lotId: 'l1' }), 'INS-0001')).toEqual({
      code: 'INS-0001',
      quantity: '2',
      kind: 'consumption',
      lotId: 'l1',
    });
  });
});
