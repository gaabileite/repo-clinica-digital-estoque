import { isUUID } from 'class-validator';

/** Cursor de paginação por chave: preso ao escopo da consulta (clínica e filtros) e ao id do último registro. */
export interface KeysetCursor {
  scope: string;
  id: string;
}

export const encodeKeysetCursor = (payload: KeysetCursor & Record<string, unknown>): string =>
  Buffer.from(JSON.stringify(payload)).toString('base64url');

/**
 * Lê o cursor: sem cursor, nulo; com base64url válido, escopo igual, id UUID e os campos que `hasFields`
 * aceita, o conteúdo; qualquer outra coisa lança o erro de `invalid` (cada rota escolhe o seu).
 */
export function decodeKeysetCursor<T extends KeysetCursor>(
  cursor: string | undefined,
  scope: string,
  hasFields: (payload: Record<string, unknown>) => boolean,
  invalid: () => Error,
): T | null {
  if (!cursor) return null;
  let payload: Record<string, unknown>;
  try {
    if (!/^[A-Za-z0-9_-]+$/.test(cursor)) throw new Error();
    payload = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')) as Record<string, unknown>;
  } catch {
    throw invalid();
  }
  const valid =
    payload !== null &&
    typeof payload === 'object' &&
    payload.scope === scope &&
    typeof payload.id === 'string' &&
    isUUID(payload.id) &&
    hasFields(payload);
  if (!valid) throw invalid();
  return payload as unknown as T;
}

/** Instante ISO 8601 que o `Date` entende. */
export const isInstant = (value: unknown): value is string =>
  typeof value === 'string' && !Number.isNaN(new Date(value).getTime());
