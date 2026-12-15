import { Link, useParams } from 'react-router-dom';
import { useResearchData } from '@/context/ResearchData';
import { fetchStationForecast, fetchStationHistory, fetchTrends } from '@/lib/researchApi';
import { useAsync } from '@/lib/useAsync';
import { formatNumber, formatPercent, shortFinancialYear, titleCase } from '@/lib/format';
import { municipalRates, percentChange } from '@/lib/summary';
import { rankingLines, riskReason, trendLines } from '@/lib/stationInsights';
import { RiskBadge } from '@/components/ui/Badge';
import { EmptyState, ErrorState, Panel, PanelSkeleton, Provenance, Skeleton } from '@/components/ui/States';
import { TrendChart } from '@/components/analysis/TrendChart';
import { CategoryAnalysis } from '@/components/analysis/CategoryAnalysis';
import { FeatureImportance, RiskScale } from '@/components/analysis/ModelExplanation';

export function StationPage() {
  const station = decodeURIComponent(useParams().station ?? '');
  const { stations } = useResearchData();

  const prediction = useAsync(() => fetchStationForecast(station), [station]);
  const history = useAsync(() => fetchStationHistory(station), [station]);
  const trends = useAsync(() => fetchTrends({ station }), [station]);

  if (prediction.error?.startsWith('Unknown station')) {
    return (
      <div className="page">
        <div className="panel">
          <EmptyState title="Station not found" action={<Link className="btn btn-secondary" to="/stations">Browse all stations</Link>}>
            There is no station called "{station}" in the dataset.
          </EmptyState>
        </div>
      </div>
    );
  }

  const name = titleCase(station);
  if (prediction.error) {
    return (
      <div className="page">
        <header className="page-head"><div><h1>{name}</h1></div></header>
        <div className="panel"><ErrorState message={prediction.error} onRetry={prediction.reload} /></div>
      </div>
    );
  }

  const p = prediction.data;
  const change = p ? percentChange(p.last_actual_crime_count, p.predicted_crime_count) : null;
  const years = history.data?.history ?? [];
  const prior = years[years.length - 2];
  const latest = years[years.length - 1];
  const priorChange = latest && prior ? percentChange(prior.crime_count, latest.crime_count) : null;
  const lastThree = years.slice(-3);
  const lastThreeMean = lastThree.length ? lastThree.reduce((sum, y) => sum + y.crime_count, 0) / lastThree.length : null;
  const self = stations?.find((s) => s.station === station);
  const rate = p?.loc_mn && stations ? municipalRates(stations).get(p.loc_mn) : null;

  return (
    <div className="page">
      <nav className="crumbs" aria-label="Breadcrumb">
        <Link to="/stations">Stations</Link> <span aria-hidden="true">/</span> <span aria-current="page">{name}</span>
      </nav>
      <header className="page-head">
        <div>
          <h1>{name}</h1>
          <p>
            {p
              ? `${titleCase(p.loc_mn)}${p.dc_mn && p.dc_mn !== p.loc_mn ? `, ${titleCase(p.dc_mn)} district` : ''}, ${p.province ?? 'province not recorded'}`
              : ' '}
            {self?.latitude != null && self.longitude != null && (
              <span className="muted"> · {self.latitude.toFixed(3)}, {self.longitude.toFixed(3)}</span>
            )}
          </p>
        </div>
        <Link className="btn btn-secondary" to={`/forecasting?station=${encodeURIComponent(station)}`}>Open in forecasting</Link>
      </header>

      <section className="split-figures" aria-label="Observed figures and model outputs">
        <div className="figure-group">
          <header><h2>Historical observations</h2><Provenance kind="observed" /></header>
          {p ? (
            <dl>
              <div><dt>Recorded, {shortFinancialYear(p.last_actual_financial_year)}</dt><dd>{formatNumber(p.last_actual_crime_count)}</dd></div>
              <div><dt>Change on prior year</dt><dd>{formatPercent(priorChange)}</dd></div>
              <div><dt>Mean of last 3 years</dt><dd>{formatNumber(lastThreeMean)}</dd></div>
            </dl>
          ) : <Skeleton height={62} />}
        </div>
        <div className="figure-group figure-model">
          <header><h2>Model outputs</h2><Provenance kind="model" /></header>
          {p ? (
            <dl>
              <div><dt>Forecast, {shortFinancialYear(p.target_financial_year)}</dt><dd>{formatNumber(p.predicted_crime_count)}</dd></div>
              <div><dt>Change on recorded</dt><dd>{formatPercent(change)}</dd></div>
              <div><dt>Risk class</dt><dd><RiskBadge level={p.risk_level} /></dd></div>
            </dl>
          ) : <Skeleton height={62} />}
        </div>
      </section>

      <Panel title="Historical crime trend" description="Recorded totals, the model's predictions for its held-out test years, and the forecast.">
        {trends.error ? <ErrorState message={trends.error} onRetry={trends.reload} /> : trends.data ? <TrendChart trends={trends.data} subject={name} height={300} /> : <PanelSkeleton height={300} label="Loading trend" />}
      </Panel>

      <div className="grid-1-1">
        <Panel
          title="Why this classification"
          description="Risk class follows directly from the forecast and two fixed thresholds."
          note={p?.recommended_attention}
        >
          {p ? (
            <>
              <RiskScale forecast={p.predicted_crime_count} q33={p.q33} q66={p.q66} level={p.risk_level} />
              <p className="note-gap">{riskReason(p)}</p>
            </>
          ) : <PanelSkeleton height={130} label="Loading classification" />}
        </Panel>
        <Panel title="In context" description="Where this station sits among the others.">
          {stations && (p || history.data) ? (
            <ul className="fact-list">
              {rankingLines(stations, station).map((line) => <li key={line}>{line}</li>)}
              {history.data && trendLines(history.data.history).map((line) => <li key={line}>{line}</li>)}
              {rate != null && (
                <li>{titleCase(p?.loc_mn)} has a municipal forecast of {formatNumber(rate)} crimes per 100,000 residents, across all its stations.</li>
              )}
            </ul>
          ) : history.error ? <ErrorState message={history.error} onRetry={history.reload} /> : <PanelSkeleton height={130} label="Loading context" />}
        </Panel>
      </div>

      <Panel title="Crime category breakdown" description="Recorded counts for the latest year. The model forecasts the station total only, so categories have no forecast.">
        <CategoryAnalysis scope={{ station }} subject={name} />
      </Panel>

      <div className="grid-1-1">
        <Panel
          title="Inputs to this forecast"
          description={p ? `The station's own ${shortFinancialYear(p.info.base_financial_year)} figures, which the model uses to forecast the change to the next year.` : 'The station-specific values the model used.'}
        >
          {p ? (
            <dl className="plain-dl">
              <div><dt>Input year</dt><dd>{p.info.base_financial_year}</dd></div>
              <div><dt>Recorded total, all 32 categories</dt><dd>{formatNumber(p.info.base_crime_count)}</dd></div>
              <div><dt>Local municipality</dt><dd>{titleCase(p.loc_mn)}</dd></div>
              <div><dt>District municipality</dt><dd>{titleCase(p.dc_mn)}</dd></div>
              <div><dt>Coordinates</dt><dd>{self?.latitude != null && self.longitude != null ? `${self.latitude.toFixed(3)}, ${self.longitude.toFixed(3)}` : 'Not recorded'}</dd></div>
              <div><dt>Forecast year</dt><dd>{p.target_financial_year}</dd></div>
            </dl>
          ) : <PanelSkeleton height={150} label="Loading inputs" />}
        </Panel>
        <Panel title="What the model relies on" description="Random forest feature importance.">
          {p ? <FeatureImportance drivers={p.drivers} /> : <PanelSkeleton height={150} label="Loading importance" />}
        </Panel>
      </div>
    </div>
  );
}
