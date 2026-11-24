/** Keep each pictogram chart within twenty symbols, using steps of 1, 2 or 5. */
export function unitsPerSymbol(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 1;
  const desired = value / 20;
  const magnitude = 10 ** Math.floor(Math.log10(desired));
  const fraction = desired / magnitude;
  const step = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 5 ? 5 : 10;
  return Number((step * magnitude).toPrecision(12));
}
