// Plain-language facts for the station card, derived only from data the API
// already returns -- written for non-technical readers, so every line is a
// sentence someone could repeat in a briefing.
import type { ResearchPrediction, ResearchStation, ResearchStationHistoryYear } from '@/types/research';
import { formatNumber } from '@/lib/format';

export function riskReason(p: ResearchPrediction): string {
  const forecast = formatNumber(p.predicted_crime_count);
  if (p.risk_level === 'High') {
    return `Rated High because the forecast of ${forecast} crimes is above ${formatNumber(p.q66)}, the level that marks the busiest third of stations in past years.`;
  }
  if (p.risk_level === 'Medium') {
    return `Rated Medium because the forecast of ${forecast} crimes is between ${formatNumber(p.q33)} and ${formatNumber(p.q66)}, the middle third of stations in past years.`;
  }
  return `Rated Low because the forecast of ${forecast} crimes is below ${formatNumber(p.q33)}, the level that marks the quietest third of stations in past years.`;
}

function ordinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
}

/** Rank by forecast crime count, highest first, within the province and nationally. */
export function rankingLines(stations: ResearchStation[], station: string): string[] {
  const ranked = stations
    .filter((s) => s.predicted_crime_count !== null)
    .sort((a, b) => (b.predicted_crime_count ?? 0) - (a.predicted_crime_count ?? 0));
  const self = ranked.find((s) => s.station === station);
  if (!self) return [];

  const lines: string[] = [];
  if (self.province) {
    const inProvince = ranked.filter((s) => s.province === self.province);
    const rank = inProvince.indexOf(self) + 1;
    lines.push(`${ordinal(rank)} highest forecast of ${formatNumber(inProvince.length)} stations in ${self.province}.`);
  }
  const national = ranked.indexOf(self) + 1;
  const pct = (national / ranked.length) * 100;
  lines.push(
    pct <= 50
      ? `In the top ${formatNumber(Math.max(1, Math.ceil(pct)))}% of stations nationally (${ordinal(national)} of ${formatNumber(ranked.length)}).`
      : `${ordinal(national)} of ${formatNumber(ranked.length)} stations nationally.`,
  );
  return lines;
}

/** Recent direction: the current run of rising/falling years, and distance from the recent peak. */
export function trendLines(history: ResearchStationHistoryYear[]): string[] {
  const n = history.length;
  if (n < 2) return [];
  const lines: string[] = [];

  const last = history[n - 1].crime_count;
  const rising = last > history[n - 2].crime_count;
  let run = 1;
  for (let i = n - 2; i > 0; i--) {
    const up = history[i].crime_count > history[i - 1].crime_count;
    if (up !== rising) break;
    run++;
  }
  lines.push(
    run > 1
      ? `Recorded crime has ${rising ? 'risen' : 'fallen'} ${run} years in a row.`
      : `Recorded crime ${rising ? 'rose' : 'fell'} in the latest year.`,
  );

  const recent = history.slice(-5);
  const peak = recent.reduce((a, b) => (b.crime_count > a.crime_count ? b : a));
  if (peak === history[n - 1]) {
    lines.push(`The latest year is the highest of the last ${recent.length} years.`);
  } else {
    const below = ((peak.crime_count - last) / peak.crime_count) * 100;
    lines.push(`Now ${formatNumber(below, 0)}% below its ${recent.length}-year peak of ${formatNumber(peak.crime_count)}.`);
  }
  return lines;
}
