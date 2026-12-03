import { describe, expect, it } from 'vitest';
import { decodeKeysetCursor, encodeKeysetCursor, isInstant } from './keyset-cursor';

const ID = '11111111-1111-4111-8111-111111111111';
const invalid = () => new Error('invalid');
const decode = (cursor: string | undefined, scope = 's1') =>
  decodeKeysetCursor(cursor, scope, (p) => isInstant(p.occurredAt), invalid);

describe('keyset cursor', () => {
  it('round trip and no cursor', () => {
    const payload = { scope: 's1', id: ID, occurredAt: '2026-11-05T10:00:00.000Z' };
    expect(decode(encodeKeysetCursor(payload))).toEqual(payload);
    expect(decode(undefined)).toBeNull();
  });

  it.each([
    ['not base64url', 'a+b/c='],
    ['not JSON', Buffer.from('lixo').toString('base64url')],
    ['JSON null', Buffer.from('null').toString('base64url')],
    ['another scope', encodeKeysetCursor({ scope: 's2', id: ID, occurredAt: '2026-11-05T10:00:00.000Z' })],
    ['id not a UUID', encodeKeysetCursor({ scope: 's1', id: 'abc', occurredAt: '2026-11-05T10:00:00.000Z' })],
    ['field refused', encodeKeysetCursor({ scope: 's1', id: ID, occurredAt: 'ontem' })],
  ])('refuses a cursor with %s', (_, cursor) => {
    expect(() => decode(cursor)).toThrow('invalid');
  });
});
