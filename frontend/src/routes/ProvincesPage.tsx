import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useResearchData } from '@/context/ResearchData';
import { formatNumber, formatPercent } from '@/lib/format';
import { financialYearLabel, percentChange, totals, type Totals } from '@/lib/summary';
import { RISK_LEVEL_COLORS } from '@/lib/constants';
import { ErrorState, Panel, PanelSkeleton } from '@/components/ui/States';

const UNRECORDED = 'Province not recorded';

function RiskMix({ t }: { t: Totals }) {
  const rated = t.risk.Low + t.risk.Medium + t.risk.High;
  if (!rated) return null;
  const label = `${t.risk.High} high, ${t.risk.Medium} medium, ${t.risk.Low} low`;
  return (
    <span className="risk-stack risk-stack-small" role="img" aria-label={label} title={label}>
      {(['High', 'Medium', 'Low'] as const).map((level) => (
        <span key={level} style={{ width: `${(t.risk[level] / rated) * 100}%`, background: RISK_LEVEL_COLORS[level] }} />
      ))}
    </span>
  );
}

export function ProvincesPage() {
  const { stations, error, reload } = useResearchData();

  const rows = useMemo(() => {
    const byProvince = new Map<string, NonNullable<typeof stations>>();
    for (const s of stations ?? []) {
      const key = s.province ?? UNRECORDED;
      byProvince.set(key, [...(byProvince.get(key) ?? []), s]);
    }
    return [...byProvince.entries()]
      .map(([province, list]) => ({ province, t: totals(list) }))
      .sort((a, b) => b.t.forecast - a.t.forecast);
  }, [stations]);

  if (error) return <div className="page"><div className="panel"><ErrorState message={error} onRetry={reload} /></div></div>;

  if (!stations) {
    return (
      <div className="page">
        <header className="page-head"><div><h1>Provinces</h1></div></header>
        <PanelSkeleton height={420} label="Loading provinces" />
      </div>
    );
  }

  const latestYear = stations[0]?.latest_year ?? 0;
  const recordedLabel = financialYearLabel(latestYear);
  const forecastLabel = financialYearLabel(latestYear + 1);
  const national = totals(stations);
  const mapped = rows.filter((r) => r.province !== UNRECORDED);
  const fastest = [...mapped].sort(
    (a, b) => (percentChange(b.t.recorded, b.t.forecast) ?? -Infinity) - (percentChange(a.t.recorded, a.t.forecast) ?? -Infinity),
  )[0];
  const fastestChange = fastest ? percentChange(fastest.t.recorded, fastest.t.forecast) : null;
  const maxForecast = Math.max(...rows.map((r) => r.t.forecast), 1);

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>Provinces</h1>
          <p>
            {rows[0]?.province} has the largest forecast, {formatNumber(rows[0]?.t.forecast)} recorded crimes in {forecastLabel}.{' '}
            {fastestChange !== null &&
              (fastestChange > 0
                ? `${fastest.province} has the largest forecast rise, ${formatPercent(fastestChange)} on ${recordedLabel}.`
                : `Every province is forecast to fall; ${fastest.province} the least, at ${formatPercent(fastestChange)}.`)}
          </p>
        </div>
      </header>

      <Panel
        title="Provincial comparison"
        description="Ranked by forecast crime count. Select a province to open it in the overview."
        note="The risk bar shows the share of a province's stations in each class."
      >
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Province</th>
                <th className="num">Stations</th>
                <th className="num">Recorded {recordedLabel}</th>
                <th className="num">Forecast {forecastLabel}</th>
                <th aria-hidden="true" />
                <th className="num">Change</th>
                <th>High, medium, low</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ province, t }) => {
                const change = percentChange(t.recorded, t.forecast);
                return (
                  <tr key={province}>
                    <td>
                      {province === UNRECORDED ? province : <Link to={`/dashboard?province=${encodeURIComponent(province)}`}>{province}</Link>}
                    </td>
                    <td className="num">{formatNumber(t.stations)}</td>
                    <td className="num">{formatNumber(t.recorded)}</td>
                    <td className="num">{formatNumber(t.forecast)}</td>
                    <td className="cell-bar" aria-hidden="true"><span style={{ width: `${(t.forecast / maxForecast) * 100}%` }} /></td>
                    <td className={`num ${change && change > 0 ? 'up' : 'down'}`}>{formatPercent(change)}</td>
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
                <td />
                <td className="num">{formatPercent(percentChange(national.recorded, national.forecast))}</td>
                <td><RiskMix t={national} /></td>
              </tr>
            </tfoot>
          </table>
        </div>
      </Panel>
    </div>
  );
}
