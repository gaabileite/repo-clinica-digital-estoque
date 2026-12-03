import { recifeCivilDate } from '@/lib/civil-date';
import type { ReportMovement } from './preview-data';

export type GroupBy = 'item' | 'clinic' | 'week';

// As quantidades têm três casas decimais. Somar milésimos mantém os limites da ABC exatos.
const quantityScale = 1000;

export function reportStartDate(days: number): string {
  return recifeCivilDate(days - 1);
}

function weekStart(value: string): string {
  const date = new Date(value + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
  return date.toISOString().slice(0, 10);
}

export function consumptionRows(records: ReportMovement[], groupBy: GroupBy) {
  const totals = new Map<string, { label: string; unit: string; thousandths: number }>();
  for (const record of records) {
    if (record.kind !== 'consumption' && record.kind !== 'return') continue;
    const { item, clinic, date } = record;
    const key = groupBy === 'week' ? weekStart(date) : groupBy === 'clinic' ? clinic : item.code;
    const label = groupBy === 'item' ? item.name : key;
    const current = totals.get(key)?.thousandths ?? 0;
    const quantity = Math.round(record.quantity * quantityScale);
    const delta = record.kind === 'return' ? -quantity : quantity;
    totals.set(key, { label, unit: item.unit, thousandths: current + delta });
  }
  const rows = [...totals.entries()]
    .filter(([, row]) => row.thousandths > 0)
    .map(([key, { label, unit, thousandths }]) => ({ key, label, unit, quantity: thousandths / quantityScale }));
  return rows.sort((a, b) => (groupBy === 'week' ? a.label.localeCompare(b.label) : b.quantity - a.quantity));
}

export function abcRows(records: ReportMovement[]) {
  const rows = consumptionRows(records, 'item').map((row) => ({
    row,
    thousandths: Math.round(row.quantity * quantityScale),
  }));
  const totals = new Map<string, number>();
  for (const { row, thousandths } of rows) totals.set(row.unit, (totals.get(row.unit) ?? 0) + thousandths);
  const accumulate = new Map<string, number>();
  return rows
    .sort((a, b) => a.row.unit.localeCompare(b.row.unit, 'pt-BR'))
    .map(({ row, thousandths }) => {
      const previous = accumulate.get(row.unit) ?? 0;
      const total = totals.get(row.unit) ?? thousandths;
      const cumulative = previous + thousandths;
      accumulate.set(row.unit, cumulative);
      // RF-40: a classe usa o acumulado após somar o insumo atual, com 80% e 95% incluídos.
      const percentage = cumulative / total;
      const category = percentage <= 0.8 ? 'A' : percentage <= 0.95 ? 'B' : 'C';
      return { ...row, percentage, category };
    });
}
