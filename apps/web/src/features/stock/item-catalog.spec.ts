import { describe, expect, it } from 'vitest';
import type { CatalogItemDto } from '@/lib/api-client/models';
import { filterItems, findItem, normalizeCode } from './item-catalog';

const item = (code: string, name: string, active = true): CatalogItemDto => ({
  id: code,
  code,
  name,
  categoryId: 'c',
  unit: 'un',
  tracksLotAndExpiry: false,
  expiryAlertLeadDays: 30,
  recordsTemperature: false,
  temperatureRange: null,
  estimatedLeadTimeDays: 7,
  active,
  version: 1,
});

const items = [
  item('INS-0001', 'Luva de procedimento'),
  item('INS-0002', 'Seringa 5 ml'),
  item('INS-0010', 'Álcool 70%'),
  item('EPI-0001', 'Máscara INS cirúrgica', false),
];

describe('item catalog', () => {
  it('finds the item by its exact code, ignoring case and surrounding spaces', () => {
    expect(findItem(items, ' ins-0002 ')?.name).toBe('Seringa 5 ml');
    expect(findItem(items, 'INS-000')).toBeNull();
    expect(normalizeCode('  epi-0001')).toBe('EPI-0001');
  });

  it('lists every item when nothing was typed', () => {
    expect(filterItems(items, '  ')).toHaveLength(4);
  });

  it('filters by code or name, ignoring case and accents, with codes that start with the text first', () => {
    expect(filterItems(items, 'ins').map((i) => i.code)).toEqual(['INS-0001', 'INS-0002', 'INS-0010', 'EPI-0001']);
    expect(filterItems(items, 'alcool').map((i) => i.code)).toEqual(['INS-0010']);
    expect(filterItems(items, '0001').map((i) => i.code)).toEqual(['INS-0001', 'EPI-0001']);
    expect(filterItems(items, 'xyz')).toEqual([]);
  });
});
