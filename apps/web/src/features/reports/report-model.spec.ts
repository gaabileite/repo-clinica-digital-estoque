import { describe, expect, it } from 'vitest';
import { recifeCivilDate } from '@/lib/civil-date';
import type { ReportMovement } from './preview-data';
import { abcRows, consumptionRows } from './report-model';

function movement(
  code: string,
  quantity: number,
  {
    kind = 'consumption',
    date = '2026-11-25',
    unit = 'pacote',
  }: {
    kind?: ReportMovement['kind'];
    date?: string;
    unit?: string;
  } = {},
): ReportMovement {
  return {
    id: code,
    clinic: 'Odontologia',
    date,
    item: { code, name: code, category: 'Curativos', unit },
    kind,
    quantity,
  };
}

describe('consumo líquido', () => {
  it('desconta devoluções e exclui perdas e insumos com total nulo ou negativo', () => {
    const rows = consumptionRows(
      [
        movement('Gaze', 10.125),
        movement('Gaze', 3.1, { kind: 'return' }),
        movement('Gaze', 4, { kind: 'expiry-loss' }),
        movement('Gaze', 5, { kind: 'damage-discard' }),
        movement('Atadura', 0.1),
        movement('Atadura', 0.2),
        movement('Atadura', 0.3, { kind: 'return' }),
        movement('Compressa', 1, { kind: 'return' }),
      ],
      'item',
    );

    expect(rows).toEqual([{ key: 'Gaze', label: 'Gaze', unit: 'pacote', quantity: 7.025 }]);
  });

  it('agrupa domingo e segunda-feira em semanas distintas, começando pela segunda', () => {
    const rows = consumptionRows(
      [
        movement('Gaze', 1, { date: '2026-11-22' }),
        movement('Gaze', 2, { date: '2026-11-23' }),
        movement('Gaze', 3, { date: '2026-11-24' }),
      ],
      'week',
    );

    expect(rows.map(({ key, quantity }) => [key, quantity])).toEqual([
      ['2026-11-16', 1],
      ['2026-11-23', 5],
    ]);
  });
});

describe('Curva ABC', () => {
  it('inclui o insumo atual no acumulado do RF-40, com 80% em A e 95% em B', () => {
    const rows = abcRows([
      movement('Compressa', 0.05),
      movement('Atadura', 0.2),
      movement('Gaze', 0.6),
      movement('Esparadrapo', 0.15),
      movement('Luvas', 20, { unit: 'caixa' }),
    ]);

    expect(
      rows.filter((row) => row.unit === 'pacote').map(({ key, percentage, category }) => [key, percentage, category]),
    ).toEqual([
      ['Gaze', 0.6, 'A'],
      ['Atadura', 0.8, 'A'],
      ['Esparadrapo', 0.95, 'B'],
      ['Compressa', 1, 'C'],
    ]);
    expect(rows.find((row) => row.key === 'Luvas')).toMatchObject({ percentage: 1, category: 'C' });
  });
});

it('formata a data civil de Recife antes da meia-noite local', () => {
  const instant = Date.parse('2026-11-25T02:30:00Z');
  expect(recifeCivilDate(0, instant)).toBe('2026-11-24');
  expect(recifeCivilDate(1, instant)).toBe('2026-11-23');
});
