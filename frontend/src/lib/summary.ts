// Aggregates over the station list, shared by the overview and province pages.
import type { ResearchStation, RiskLevel } from '@/types/research';

/** 2022 -> "2022/23", matching how SAPS labels its April–March years. */
export function financialYearLabel(startYear: number): string {
  return `${startYear}/${String((startYear + 1) % 100).padStart(2, '0')}`;
}

// `latest_population` is the population of the station's local municipality,
// repeated on every station in it -- not the people one station serves. So a
// rate only means something per municipality: all its stations' crime over
// its population, counting the population once.

/** Local municipality -> forecast crimes per 100,000 residents. */
export function municipalRates(stations: ResearchStation[]): Map<string, number> {
  const acc = new Map<string, { forecast: number; population: number }>();
  for (const s of stations) {
    if (!s.loc_mn || !s.latest_population || s.predicted_crime_count === null) continue;
    const entry = acc.get(s.loc_mn) ?? { forecast: 0, population: s.latest_population };
    entry.forecast += s.predicted_crime_count;
    acc.set(s.loc_mn, entry);
  }
  return new Map([...acc].map(([mn, e]) => [mn, (e.forecast / e.population) * 100_000]));
}

export function forecastChange(s: ResearchStation): number | null {
  if (s.predicted_crime_count === null) return null;
  return s.predicted_crime_count - s.latest_crime_count;
}

export function percentChange(from: number, to: number): number | null {
  return from > 0 ? (to - from) / from : null;
}

export interface Totals {
  stations: number;
  recorded: number;
  forecast: number;
  population: number;
  rising: number;
  risk: Record<RiskLevel, number>;
}

export function totals(stations: ResearchStation[]): Totals {
  const t: Totals = { stations: 0, recorded: 0, forecast: 0, population: 0, rising: 0, risk: { Low: 0, Medium: 0, High: 0 } };
  const counted = new Set<string>();
  for (const s of stations) {
    t.stations += 1;
    t.recorded += s.latest_crime_count;
    t.forecast += s.predicted_crime_count ?? 0;
    if (s.loc_mn && s.latest_population && !counted.has(s.loc_mn)) {
      counted.add(s.loc_mn);
      t.population += s.latest_population;
    }
    if ((forecastChange(s) ?? 0) > 0) t.rising += 1;
    if (s.risk_level) t.risk[s.risk_level] += 1;
  }
  return t;
}

/** Cut points splitting the values into thirds. */
export function terciles(values: number[]): [number, number] {
  const sorted = [...values].sort((a, b) => a - b);
  const at = (q: number) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] ?? 0;
  return [at(1 / 3), at(2 / 3)];
}
