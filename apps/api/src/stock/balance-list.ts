import { BadRequestException } from '@nestjs/common';
import type { StockSituation } from '../domain';
import type { ItemBalance } from './stock-metrics';

export const BALANCE_SORT_FIELDS = [
  'name',
  'code',
  'balance',
  'criticalLevel',
  'coverageDays',
  'nearestExpiry',
  'situation',
] as const;
export type BalanceSortField = (typeof BALANCE_SORT_FIELDS)[number];

export interface BalanceListQuery {
  q?: string;
  categoryId?: string;
  situation?: StockSituation;
  /** Tem pelo menos um lote vencido / pelo menos um lote a vencer. */
  expiry?: 'expired' | 'expiring';
  /** Validade utilizável mais próxima dentro destes dias. */
  expiringWithinDays?: number;
  lotControl?: 'yes' | 'no';
  temperature?: 'yes' | 'no';
  /** `-campo` ordena de forma decrescente. Padrão: `-criticalLevel`. */
  sort?: string;
  limit?: number;
  cursor?: string;
}

export interface BalancePage<T> {
  data: T[];
  page: { nextCursor: string | null; total: number; totalInClinic: number };
}

const COLLATOR = new Intl.Collator('pt-BR', { sensitivity: 'base', numeric: true });

const SEVERITY: Record<StockSituation, number> = { 'out-of-stock': 3, critical: 2, reorder: 1, adequate: 0 };

/** Em minúsculas e sem acentos, para "Álcool" casar com "alcool". */
export const normalizeText = (s: string): string => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

export function parseSort(sort: string | undefined): { field: BalanceSortField; dir: 1 | -1 } {
  const raw = sort ?? '-criticalLevel';
  const desc = raw.startsWith('-');
  const field = (desc ? raw.slice(1) : raw) as BalanceSortField;
  if (!(BALANCE_SORT_FIELDS as readonly string[]).includes(field)) {
    throw new BadRequestException({ code: 'INVALID_SORT', detail: `Ordenação inválida: ${raw}.` });
  }
  return { field, dir: desc ? -1 : 1 };
}

export const encodeCursor = (offset: number): string => Buffer.from(JSON.stringify({ offset })).toString('base64url');

export function decodeCursor(cursor: string | undefined): number {
  if (!cursor) return 0;
  try {
    const { offset } = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')) as { offset?: unknown };
    if (typeof offset === 'number' && Number.isInteger(offset) && offset >= 0) return offset;
  } catch {
    /* segue para o erro abaixo */
  }
  throw new BadRequestException({ code: 'INVALID_CURSOR', detail: 'Cursor de paginação inválido.' });
}

/** -1, 0 ou 1 para números e datas ISO, que se comparam direto. */
function compareValues<T extends string | number>(a: T, b: T): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

function matches(b: ItemBalance, q: BalanceListQuery): boolean {
  const { item } = b;
  if (q.q) {
    const needle = normalizeText(q.q);
    if (!normalizeText(item.name).includes(needle) && !normalizeText(item.code).includes(needle)) return false;
  }
  if (q.categoryId && item.categoryId !== q.categoryId) return false;
  if (q.situation && b.situation !== q.situation) return false;
  if (q.expiry === 'expired' && b.expiredLots === 0) return false;
  if (q.expiry === 'expiring' && b.expiringLots === 0) return false;
  if (q.expiringWithinDays !== undefined && !(b.nearestExpiry && b.nearestExpiry.daysToExpiry <= q.expiringWithinDays))
    return false;
  if (q.lotControl && item.tracksLotAndExpiry !== (q.lotControl === 'yes')) return false;
  if (q.temperature && item.recordsTemperature !== (q.temperature === 'yes')) return false;
  return true;
}

function sortValue(b: ItemBalance, field: BalanceSortField): number | string | null {
  switch (field) {
    case 'name':
      return b.item.name;
    case 'code':
      return b.item.code;
    case 'balance':
      return b.balance.toNumber();
    case 'criticalLevel':
      return b.criticalLevel;
    case 'coverageDays':
      return b.coverageDays;
    case 'nearestExpiry':
      return b.nearestExpiry ? b.nearestExpiry.expiresOn : null;
    case 'situation':
      return SEVERITY[b.situation] * 100 + b.criticalLevel;
  }
}

/** Filtra, ordena e pagina os saldos de uma clínica. Nulos (sem cobertura, sem validade) vão sempre por último. */
export function applyBalanceQuery(rows: ItemBalance[], q: BalanceListQuery): BalancePage<ItemBalance> {
  const { field, dir } = parseSort(q.sort);
  const offset = decodeCursor(q.cursor);
  const limit = q.limit ?? 50;

  const filtered = rows.filter((r) => matches(r, q));
  filtered.sort((a, b) => {
    const va = sortValue(a, field);
    const vb = sortValue(b, field);
    if (va === null && vb !== null) return 1;
    if (vb === null && va !== null) return -1;
    if (va !== null && vb !== null) {
      // Texto ordena pela colação pt-BR (sem diferença de acento e maiúsculas); números e datas ISO se comparam direto.
      const order = typeof va === 'string' && typeof vb === 'string' ? COLLATOR.compare(va, vb) : compareValues(va, vb);
      if (order !== 0) return order * dir;
    }
    return COLLATOR.compare(a.item.name, b.item.name) || a.item.code.localeCompare(b.item.code);
  });

  const data = filtered.slice(offset, offset + limit);
  const next = offset + limit;
  return {
    data,
    page: {
      nextCursor: next < filtered.length ? encodeCursor(next) : null,
      total: filtered.length,
      totalInClinic: rows.length,
    },
  };
}
