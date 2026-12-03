import { DAY_MS } from '../domain';

/** Status como o banco grava. */
export type IncorrectReceiptDbStatus = 'AWAITING_EXCHANGE' | 'EXCHANGED' | 'INCORPORATED' | 'DISCARDED';

/** Status como a API mostra. "overdue" não é gravado: é um registro aguardando cujo prazo já venceu. */
export const INCORRECT_RECEIPT_STATUSES = ['awaiting', 'overdue', 'exchanged', 'incorporated', 'discarded'] as const;
export type IncorrectReceiptApiStatus = (typeof INCORRECT_RECEIPT_STATUSES)[number];

/** RF-04 / RN-12: dias de espera pela troca, contados da data da notificação. */
export const DEFAULT_DEADLINE_DAYS = 45;

const parse = (iso: string): Date => new Date(`${iso}T00:00:00Z`);

/** Dias inteiros de uma data civil a outra (negativo quando `toIso` é anterior). */
export const civilDaysBetween = (fromIso: string, toIso: string): number =>
  Math.round((parse(toIso).getTime() - parse(fromIso).getTime()) / DAY_MS);

/** RN-12: o prazo vence quando os dias desde a notificação são iguais ou maiores que o prazo. */
export const isDeadlineReached = (notifiedOn: string, today: string, deadlineDays: number): boolean =>
  civilDaysBetween(notifiedOn, today) >= deadlineDays;

const API_STATUS: Record<Exclude<IncorrectReceiptDbStatus, 'AWAITING_EXCHANGE'>, IncorrectReceiptApiStatus> = {
  EXCHANGED: 'exchanged',
  INCORPORATED: 'incorporated',
  DISCARDED: 'discarded',
};

export interface IncorrectReceiptView {
  status: IncorrectReceiptApiStatus;
  /** Dias da notificação até hoje (registros abertos) ou até a resolução (os fechados). */
  daysSinceNotified: number;
  /** Dias que ainda faltam esperar (0 quando vencido); nulo depois que o registro fecha. */
  daysRemaining: number | null;
}

/** Pure: no database and no clock. */
export function describeIncorrectReceipt(input: {
  status: IncorrectReceiptDbStatus;
  notifiedOn: string;
  resolvedOn: string | null;
  today: string;
  deadlineDays: number;
}): IncorrectReceiptView {
  if (input.status === 'AWAITING_EXCHANGE') {
    const daysSinceNotified = civilDaysBetween(input.notifiedOn, input.today);
    return {
      status: daysSinceNotified >= input.deadlineDays ? 'overdue' : 'awaiting',
      daysSinceNotified,
      daysRemaining: Math.max(0, input.deadlineDays - daysSinceNotified),
    };
  }
  return {
    status: API_STATUS[input.status],
    daysSinceNotified: civilDaysBetween(input.notifiedOn, input.resolvedOn ?? input.today),
    daysRemaining: null,
  };
}
