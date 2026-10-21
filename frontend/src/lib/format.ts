// Presentation-only formatting helpers. Source data (station/municipality
// names) is lowercase in the authoritative dataset; these never change the
// underlying values, only how they're displayed.

const SMALL_WORDS = new Set(['of', 'and', 'the', 'en', 'van', 'de']);

export function titleCase(value: string | null | undefined): string {
  if (!value) return '—';
  return value
    .split(' ')
    .map((word, i) => (i > 0 && SMALL_WORDS.has(word) ? word : word.length ? word[0].toUpperCase() + word.slice(1) : word))
    .join(' ');
}

export function shortFinancialYear(fy: string): string {
  const [start, end] = fy.split('/');
  return `${start}/${end.slice(2)}`;
}

/** 0.052 -> "+5.2%", with a true minus sign for falls. */
export function formatPercent(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const pct = Math.abs(value * 100).toLocaleString(undefined, { maximumFractionDigits: digits, minimumFractionDigits: digits });
  return `${value > 0 ? '+' : value < 0 ? '−' : ''}${pct}%`;
}

export function formatSigned(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  const n = Math.round(Math.abs(value)).toLocaleString();
  return `${value > 0 ? '+' : value < 0 ? '−' : ''}${n}`;
}

export function formatNumber(value: number | null | undefined, digits = 0): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return value.toLocaleString(undefined, { maximumFractionDigits: digits });
}
