import { useEffect, useMemo, useState } from 'react';
import { fetchStationList } from '@/lib/researchApi';
import type { ResearchStation } from '@/types/research';
import { formatNumber, formatPercent } from '@/lib/format';
import { financialYearLabel, percentChange, totals, type Totals } from '@/lib/summary';
import { Spinner } from '@/components/ui/Spinner';
import { Alert } from '@/components/ui/Alert';
import './tables.css';

function RiskMix({ t }: { t: Totals }) {
  const rated = t.risk.Low + t.risk.Medium + t.risk.High;
  if (!rated) return null;
  return (
    <span
      className="risk-mix"
      role="img"
      aria-label={`${t.risk.High} high, ${t.risk.Medium} medium, ${t.risk.Low} low`}
      title={`${t.risk.High} high · ${t.risk.Medium} medium · ${t.risk.Low} low`}
    >
      {(['High', 'Medium', 'Low'] as const).map((level) => (
        <span key={level} className={`dot-${level.toLowerCase()}`} style={{ width: `${(t.risk[level] / rated) * 100}%` }} />
      ))}
    </span>
  );
}

export function ProvincesPage() {
  const [stations, setStations] = useState<ResearchStation[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchStationList()
      .then(setStations)
      .catch((err) => setError(err instanceof Error ? err.message : 'Could not load province data.'));
  }, []);

  const rows = useMemo(() => {
    if (!stations) return [];
    const byProvince = new Map<string, ResearchStation[]>();
    for (const s of stations) {
      const key = s.province ?? 'Province not recorded';
      byProvince.set(key, [...(byProvince.get(key) ?? []), s]);
    }
    return [...byProvince.entries()]
      .map(([province, list]) => ({ province, t: totals(list) }))
      .sort((a, b) => b.t.forecast - a.t.forecast);
  }, [stations]);

  if (error) return <Alert kind="error">{error}</Alert>;
  if (!stations) return <Spinner label="Loading provinces…" />;

  const latestYear = stations[0]?.latest_year ?? 0;
  const recordedLabel = financialYearLabel(latestYear);
  const forecastLabel = financialYearLabel(latestYear + 1);
  const national = totals(stations);
  const mapped = rows.filter((r) => r.province !== 'Province not recorded');
  const fastest = [...mapped].sort(
    (a, b) => (percentChange(b.t.recorded, b.t.forecast) ?? -Infinity) - (percentChange(a.t.recorded, a.t.forecast) ?? -Infinity),
  )[0];
  const fastestChange = fastest ? percentChange(fastest.t.recorded, fastest.t.forecast) : null;

  return (
    <>
      <header className="page-head">
        <h1>Provinces</h1>
        <p>
          {rows[0]?.province} carries the largest forecast volume, {formatNumber(rows[0]?.t.forecast)} recorded crimes in{' '}
          {forecastLabel}.{' '}
          {fastestChange !== null &&
            (fastestChange > 0
              ? `${fastest.province} is forecast to rise the most, ${formatPercent(fastestChange)} on ${recordedLabel}.`
              : `Every province is forecast to fall; ${fastest.province} the least, at ${formatPercent(fastestChange)}.`)}
        </p>
      </header>

      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Province</th>
              <th className="num">Stations</th>
              <th className="num">Recorded {recordedLabel}</th>
              <th className="num">Forecast {forecastLabel}</th>
              <th className="num">Change</th>
              <th className="num">Per 100k</th>
              <th>High · Medium · Low</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ province, t }) => {
              const change = percentChange(t.recorded, t.forecast);
              return (
                <tr key={province}>
                  <td className="strong">{province}</td>
                  <td className="num">{formatNumber(t.stations)}</td>
                  <td className="num">{formatNumber(t.recorded)}</td>
                  <td className="num">{formatNumber(t.forecast)}</td>
                  <td className={`num ${change && change > 0 ? 'up' : 'down'}`}>{formatPercent(change)}</td>
                  <td className="num">{t.population ? formatNumber((t.forecast / t.population) * 100_000) : '—'}</td>
                  <td><RiskMix t={t} /></td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr>
              <td>South Africa</td>
              <td className="num">{formatNumber(national.stations)}</td>
              <td className="num">{formatNumber(national.recorded)}</td>
              <td className="num">{formatNumber(national.forecast)}</td>
              <td className="num">{formatPercent(percentChange(national.recorded, national.forecast))}</td>
              <td className="num">{formatNumber((national.forecast / national.population) * 100_000)}</td>
              <td><RiskMix t={national} /></td>
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="table-note">
        Per 100k divides forecast crime by the province's residents, from municipal population figures. The risk bar shows the share of a province's stations at each
        level.
      </p>
    </>
  );
}
