import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useResearchData } from '@/context/ResearchData';
import { fetchStationForecast, fetchTrends } from '@/lib/researchApi';
import { useAsync } from '@/lib/useAsync';
import { formatNumber, formatPercent, shortFinancialYear, titleCase } from '@/lib/format';
import { financialYearLabel, percentChange } from '@/lib/summary';
import { RiskBadge } from '@/components/ui/Badge';
import { EmptyState, ErrorState, Panel, PanelSkeleton, Provenance, Skeleton } from '@/components/ui/States';
import { TrendChart } from '@/components/analysis/TrendChart';
import { FeatureImportance, ModelEvaluationTable, RiskScale } from '@/components/analysis/ModelExplanation';

function StationPicker({ value, onPick }: { value: string; onPick: (station: string) => void }) {
  const { stations } = useResearchData();
  const [term, setTerm] = useState('');
  const query = term.trim().toLowerCase();
  const matches = query
    ? (stations ?? []).filter((s) => s.station.includes(query) || (s.loc_mn ?? '').includes(query)).slice(0, 8)
    : [];

  return (
    <div className="picker">
      <label className="field-label">
        Station
        <input
          type="search"
          className="field"
          placeholder={value ? titleCase(value) : 'Search for a station'}
          value={term}
          onChange={(e) => setTerm(e.target.value)}
        />
      </label>
      {query && (
        <ul className="picker-results">
          {matches.map((s) => (
            <li key={s.station}>
              <button onClick={() => { onPick(s.station); setTerm(''); }}>
                <b>{titleCase(s.station)}</b> <span className="muted small">{titleCase(s.loc_mn)}</span>
              </button>
            </li>
          ))}
          {matches.length === 0 && <li className="muted small picker-empty">No station by that name.</li>}
        </ul>
      )}
    </div>
  );
}

export function ForecastingPage() {
  const { stations, model, error, reload } = useResearchData();
  const [params, setParams] = useSearchParams();

  // Opens on the highest forecast, so the page is never empty on arrival.
  const fallback = useMemo(
    () => [...(stations ?? [])].sort((a, b) => (b.predicted_crime_count ?? 0) - (a.predicted_crime_count ?? 0))[0]?.station ?? '',
    [stations],
  );
  const station = params.get('station') ?? fallback;

  const prediction = useAsync(() => (station ? fetchStationForecast(station) : Promise.resolve(null)), [station]);
  const trends = useAsync(() => (station ? fetchTrends({ station }) : Promise.resolve(null)), [station]);

  if (error) return <div className="page"><div className="panel"><ErrorState message={error} onRetry={reload} /></div></div>;

  const latestYear = stations?.[0]?.latest_year;
  const forecastLabel = latestYear ? financialYearLabel(latestYear + 1) : '—';
  const p = prediction.data;
  const change = p ? percentChange(p.last_actual_crime_count, p.predicted_crime_count) : null;
  const testYears = (trends.data?.years ?? []).filter((y) => y.test_predicted !== null);

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>Forecasting</h1>
          <p>Next-year forecasts for individual stations, shown against what was recorded and how the model performed on held-out years.</p>
        </div>
        <div className="head-controls">
          <StationPicker value={station} onPick={(s) => setParams({ station: s }, { replace: true })} />
          <label className="field-label">
            Forecast year
            <select className="field" value={forecastLabel} disabled aria-describedby="forecast-year-note">
              <option>{forecastLabel}</option>
            </select>
          </label>
        </div>
      </header>
      <p className="muted small" id="forecast-year-note">
        The model forecasts one year beyond the latest recorded data, for a station's total crime count. It does not forecast
        further years or individual crime categories.
      </p>

      {prediction.error && <div className="panel"><ErrorState message={prediction.error} onRetry={prediction.reload} /></div>}
      {!prediction.error && (
        <section className="split-figures" aria-label={`Forecast for ${titleCase(station)}`}>
          <div className="figure-group">
            <header><h2>Last recorded</h2><Provenance kind="observed" /></header>
            {p ? (
              <dl>
                <div><dt>{shortFinancialYear(p.last_actual_financial_year)}</dt><dd>{formatNumber(p.last_actual_crime_count)}</dd></div>
                <div><dt>Station</dt><dd className="dd-text"><Link to={`/stations/${encodeURIComponent(station)}`}>{titleCase(station)}</Link></dd></div>
              </dl>
            ) : <Skeleton height={62} />}
          </div>
          <div className="figure-group figure-model">
            <header><h2>Forecast</h2><Provenance kind="model" /></header>
            {p ? (
              <dl>
                <div><dt>{shortFinancialYear(p.target_financial_year)}</dt><dd>{formatNumber(p.predicted_crime_count)}</dd></div>
                <div><dt>Change on recorded</dt><dd>{formatPercent(change)}</dd></div>
                <div><dt>Risk class</dt><dd><RiskBadge level={p.risk_level} /></dd></div>
              </dl>
            ) : <Skeleton height={62} />}
          </div>
        </section>
      )}

      <Panel title="Historical versus predicted" description={`${titleCase(station)}: recorded totals, predictions for the test years, and the forecast.`}>
        {trends.error ? <ErrorState message={trends.error} onRetry={trends.reload} /> : trends.data ? <TrendChart trends={trends.data} subject={titleCase(station)} height={300} /> : <PanelSkeleton height={300} label="Loading comparison" />}
      </Panel>

      <div className="grid-1-1">
        <Panel
          title="Test years for this station"
          description="Predictions for years the model never trained on, beside what was recorded."
          note="Each test prediction uses the station's actual figures for the year before, so it is a one-year-ahead test."
        >
          {trends.error ? <ErrorState message={trends.error} onRetry={trends.reload} /> : trends.data ? (
            testYears.length === 0 ? <EmptyState title="No test years for this station" /> : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Year</th>
                      <th className="num">Recorded</th>
                      <th className="num">Model</th>
                      <th className="num">Model error</th>
                    </tr>
                  </thead>
                  <tbody>
                    {testYears.map((y) => (
                      <tr key={y.financial_year}>
                        <td>{shortFinancialYear(y.financial_year)}</td>
                        <td className="num">{formatNumber(y.recorded)}</td>
                        <td className="num">{formatNumber(y.test_predicted)}</td>
                        <td className="num">{formatNumber(Math.abs((y.test_predicted ?? 0) - y.recorded))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : <PanelSkeleton height={130} label="Loading test years" />}
        </Panel>
        <Panel title="How this forecast was reached" description="Inputs, thresholds and the model's overall reliance on each feature.">
          {prediction.error ? <ErrorState message={prediction.error} onRetry={prediction.reload} /> : p ? (
            <>
              <RiskScale forecast={p.predicted_crime_count} q33={p.q33} q66={p.q66} level={p.risk_level} />
              <p className="note-gap small">
                Built from the station's {p.info.base_financial_year} figures (32 crime categories totalling {formatNumber(p.info.base_crime_count)}, plus
                its municipality and location). The model predicts the change from that year, {formatPercent(p.info.predicted_change_pct === null ? null : p.info.predicted_change_pct / 100)}.
              </p>
              <div className="note-gap"><FeatureImportance drivers={p.drivers} /></div>
            </>
          ) : <PanelSkeleton height={220} label="Loading explanation" />}
        </Panel>
      </div>

      <Panel
        title="Model performance and limitations"
        description="National results on held-out test years, across all stations."
      >
        {model ? <ModelEvaluationTable model={model} /> : <PanelSkeleton height={100} label="Loading model metrics" />}
        <ul className="fact-list note-gap">
          <li>Forecasts are estimates based on historical recorded patterns, not confirmed future events.</li>
          <li>The model sees recorded crime only. Unreported crime and changes in reporting or policing are not visible to it.</li>
          <li>It has no information about events after its data ends, and a random forest cannot predict beyond the range of values it trained on.</li>
        </ul>
        <p className="note-gap"><Link to="/about-data">About the data</Link></p>
      </Panel>
    </div>
  );
}
