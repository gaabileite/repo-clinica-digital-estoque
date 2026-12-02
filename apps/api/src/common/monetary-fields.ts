/**
 * Nomes que parecem dinheiro. Valores monetários só saem da API pelas rotas orçamentárias,
 * e só para quem tem o escopo orçamentário (RN-15, RNF-05).
 */
const MONETARY_PATTERNS = [
  /cost|price|valuation|monetary|currency|reais|brl|worth|amount/i,
  /[a-z]Value$/, // stockValue, lostValue, totalValue...
  /^value[A-Z]/, // valueInStock...
];

export const isMonetaryName = (name: string): boolean => MONETARY_PATTERNS.some((pattern) => pattern.test(name));

/** Caminhos (como `$.data[0].unitCost`) de todas as chaves do JSON cujo nome parece dinheiro. */
export function findMonetaryKeys(value: unknown, path = '$'): string[] {
  if (Array.isArray(value)) return value.flatMap((entry, index) => findMonetaryKeys(entry, `${path}[${index}]`));
  if (value !== null && typeof value === 'object') {
    return Object.entries(value as Record<string, unknown>).flatMap(([key, child]) => [
      ...(isMonetaryName(key) ? [`${path}.${key}`] : []),
      ...findMonetaryKeys(child, `${path}.${key}`),
    ]);
  }
  return [];
}
