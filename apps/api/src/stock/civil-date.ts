/** Fuso das clínicas: as validades são datas civis avaliadas aqui (contrato, seção 2). */
export const CLINIC_TIME_ZONE = 'America/Recife';

/**
 * A data civil de hoje no fuso das clínicas, como um `Date` local à meia-noite.
 * As funções do domínio (`validityStatus`, `daysUntil`) comparam datas civis, por isso recebem este valor.
 */
export function civilToday(now: Date = new Date(), timeZone: string = CLINIC_TIME_ZONE): Date {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
  const [y, m, d] = parts.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** `AAAA-MM-DD` de um Date lido de uma coluna DATE do Postgres (o Prisma o devolve à meia-noite UTC). */
export const dateColumnToCivil = (date: Date | null): string | null => (date ? date.toISOString().slice(0, 10) : null);

/** `AAAA-MM-DD` de uma data civil local. */
export function civilToIso(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * Date para uma coluna DATE do Postgres a partir de uma data civil `AAAA-MM-DD` (meia-noite UTC, como o Prisma
 * devolve).
 */
export const civilToDateColumn = (value: string): Date => new Date(`${value}T00:00:00.000Z`);

/** AAAA-MM-DD que existe no calendário (2026-02-30 não vale). */
export function isCivilDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}
