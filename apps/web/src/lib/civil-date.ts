const recifeDate = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'America/Recife',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Data civil em Recife, no formato AAAA-MM-DD usado pelos filtros e formulários. */
export function recifeCivilDate(daysAgo = 0, now = Date.now()): string {
  return recifeDate.format(now - daysAgo * 86_400_000);
}
