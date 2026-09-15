// Presentation-only formatting helpers. Source data (station/municipality
// names) is lowercase in the authoritative dataset; these never change the
// underlying values, only how they're displayed.

export function titleCase(value: string | null | undefined): string {
  if (!value) return '—';
  return value
    .split(' ')
    .map((word) => (word.length ? word[0].toUpperCase() + word.slice(1) : word))
    .join(' ');
}

export function shortFinancialYear(fy: string): string {
  const [start, end] = fy.split('/');
  return `${start}/${end.slice(2)}`;
}

export function formatNumber(value: number | null | undefined, digits = 0): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return value.toLocaleString(undefined, { maximumFractionDigits: digits });
}
