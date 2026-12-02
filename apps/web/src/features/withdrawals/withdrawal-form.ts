import { validQuantity } from '@/features/stock/operation';
import type { CreateWithdrawalDto } from '@/lib/api-client/models';

export type WithdrawalKind = CreateWithdrawalDto['kind'];

/** O que cada tipo de saída exige além de código e quantidade (RF-09, RF-10). */
export function requirementsOf(kind: WithdrawalKind) {
  return { recipient: kind === 'loan' || kind === 'donation', reason: kind === 'damage-discard' };
}

export interface WithdrawalDraft {
  code: string;
  quantity: string;
  kind: WithdrawalKind;
  lotId: string;
  recipient: string;
  reason: string;
}

export interface WithdrawalChecks {
  itemActive: boolean;
  /** A API confirmou que o saldo utilizável cobre a quantidade, e a consulta não está em andamento nem falhou. */
  availabilityConfirmed: boolean;
  /** Ids dos lotes que podem ser escolhidos (os utilizáveis). */
  usableLotIds: string[];
}

/** A saída pode ser confirmada: tudo o que o tipo exige está preenchido e a disponibilidade foi confirmada. */
export function canSubmitWithdrawal(draft: WithdrawalDraft, checks: WithdrawalChecks): boolean {
  const needs = requirementsOf(draft.kind);
  return (
    checks.itemActive &&
    validQuantity(draft.quantity) &&
    checks.availabilityConfirmed &&
    (!draft.lotId || checks.usableLotIds.includes(draft.lotId)) &&
    (!needs.recipient || draft.recipient.trim() !== '') &&
    (!needs.reason || draft.reason.trim() !== '')
  );
}

/** Corpo da E-18: só manda lote, destinatário e motivo quando valem para o tipo escolhido. */
export function buildWithdrawalBody(draft: WithdrawalDraft, itemCode: string): CreateWithdrawalDto {
  const needs = requirementsOf(draft.kind);
  return {
    code: itemCode,
    quantity: draft.quantity,
    kind: draft.kind,
    ...(draft.lotId ? { lotId: draft.lotId } : {}),
    ...(needs.recipient ? { recipient: draft.recipient.trim() } : {}),
    ...(needs.reason ? { reason: draft.reason.trim() } : {}),
  };
}
