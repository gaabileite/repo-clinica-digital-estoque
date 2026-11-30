import {
  Decimal,
  dec,
  sumQuantities,
  type Quantity,
  averageDailyConsumption,
  coverageDays,
  criticalLevel,
  daysUntil,
  fefoOrder,
  leadTime,
  stockSituation,
  validityStatus,
  type LeadTimeSample,
  type StockSituation,
  type ValidityStatus,
} from '../domain';

/** Lote sem data de validade (insumos que não controlam validade) não tem situação de validade. */
export type LotStatus = ValidityStatus | 'no-expiry';

export interface LotInput {
  id: string;
  lotCode: string;
  /** Data civil `AAAA-MM-DD`, ou nula quando o insumo não controla validade. */
  expiresOn: string | null;
  quantity: Quantity;
}

export interface LotView extends Omit<LotInput, 'quantity'> {
  quantity: Decimal;
  status: LotStatus;
  /** Dias até a validade (negativo quando já venceu); nulo quando não há data de validade. */
  daysToExpiry: number | null;
  /** RN-05: lote vencido não é utilizável. */
  usable: boolean;
  /** Primeiro lote utilizável na ordem FEFO (RN-04). */
  suggested: boolean;
}

export interface ItemInfo {
  id: string;
  code: string;
  name: string;
  categoryId: string;
  categoryName: string;
  unit: string;
  tracksLotAndExpiry: boolean;
  recordsTemperature: boolean;
  active: boolean;
  /** RF-08 / E2-H4: quantos dias antes da validade um lote passa a "a vencer". Por insumo. */
  expiryAlertLeadDays: number;
  estimatedLeadTimeDays: number;
}

export interface NearestExpiry {
  lotId: string;
  lotCode: string;
  expiresOn: string;
  daysToExpiry: number;
  status: LotStatus;
}

export interface ItemBalance {
  item: ItemInfo;
  balance: Decimal;
  usableBalance: Decimal;
  expiredQuantity: Decimal;
  expiredLots: number;
  expiringLots: number;
  nearestExpiry: NearestExpiry | null;
  avgDailyConsumption: Decimal;
  coverageDays: number | null;
  leadTimeDays: number;
  leadTimeSource: 'measured' | 'estimated';
  criticalLevel: number;
  situation: StockSituation;
}

/**
 * Classifica os lotes de um insumo: situação pela antecedência de alerta do próprio insumo, ordem FEFO, lote sugerido.
 * Lotes sem saldo ficam de fora, a menos que `includeEmpty`: aí vêm por último, na ordem FEFO, nunca utilizáveis
 * nem sugeridos (a devolução pode voltar ao lote original depois que a retirada o zerou).
 */
export function classifyLots(
  lots: LotInput[],
  alertLeadDays: number,
  today: Date,
  { includeEmpty = false }: { includeEmpty?: boolean } = {},
): LotView[] {
  const view = (lot: LotInput, usableIfValid: boolean) => {
    const dated = lot.expiresOn !== null;
    const status: LotStatus = dated ? validityStatus(lot.expiresOn as string, alertLeadDays, today) : 'no-expiry';
    const daysToExpiry = dated ? daysUntil(lot.expiresOn as string, today) : null;
    return { ...lot, quantity: dec(lot.quantity), status, daysToExpiry, usable: usableIfValid && status !== 'expired' };
  };
  let suggestedFound = false;
  const withBalance = lots
    .filter((l) => dec(l.quantity).gt(0))
    .sort(fefoOrder)
    .map((lot) => {
      const classified = view(lot, true);
      const suggested = classified.usable && !suggestedFound;
      if (suggested) suggestedFound = true;
      return { ...classified, suggested };
    });
  if (!includeEmpty) return withBalance;
  const empty = lots
    .filter((l) => !dec(l.quantity).gt(0))
    .sort(fefoOrder)
    .map((lot) => ({ ...view(lot, false), suggested: false }));
  return [...withBalance, ...empty];
}

export interface BalanceInput {
  item: ItemInfo;
  /** Lotes do insumo (lotes com quantidade zero são ignorados). */
  lots: LotInput[];
  /** RN-02: consumo menos devoluções nos últimos 30 dias, na unidade do insumo. */
  netConsumptionLast30Days: Quantity;
  /** RN-03: datas de pedido e de recebimento das entradas não estornadas do insumo. */
  leadTimeSamples: LeadTimeSample[];
  /** RF-04: margem de segurança em % (padrão 20). */
  safetyMarginPercent: number;
  /** Data civil de hoje (ver `civilToday`). */
  today: Date;
}

/** Monta o saldo de um insumo a partir dos dados brutos. Pura: sem banco e sem relógio. */
export function computeBalance(input: BalanceInput): ItemBalance {
  const { item, today } = input;
  const lots = classifyLots(input.lots, item.expiryAlertLeadDays, today);

  const sum = (list: LotView[]) => sumQuantities(list.map((l) => l.quantity));
  const usableLots = lots.filter((l) => l.usable);
  const expired = lots.filter((l) => l.status === 'expired');
  const usableBalance = sum(usableLots);

  const avg = averageDailyConsumption(input.netConsumptionLast30Days);
  const lead = leadTime(input.leadTimeSamples, item.estimatedLeadTimeDays);
  const level = criticalLevel({
    usableBalance,
    avgDailyConsumption: avg,
    leadTimeDays: lead.days,
    safetyMarginPercent: input.safetyMarginPercent,
  });

  const nearest = usableLots.find((l) => l.expiresOn !== null);
  const coverage = coverageDays(usableBalance, avg);

  return {
    item,
    balance: sum(lots),
    usableBalance,
    expiredQuantity: sum(expired),
    expiredLots: expired.length,
    expiringLots: lots.filter((l) => l.status === 'expiring').length,
    nearestExpiry: nearest
      ? {
          lotId: nearest.id,
          lotCode: nearest.lotCode,
          expiresOn: nearest.expiresOn as string,
          daysToExpiry: nearest.daysToExpiry as number,
          status: nearest.status,
        }
      : null,
    avgDailyConsumption: avg,
    coverageDays: coverage === null ? null : coverage.toDecimalPlaces(2, Decimal.ROUND_HALF_CEIL).toNumber(),
    leadTimeDays: Math.round(lead.days * 100) / 100,
    leadTimeSource: lead.source,
    criticalLevel: level,
    situation: stockSituation(level, usableBalance),
  };
}
