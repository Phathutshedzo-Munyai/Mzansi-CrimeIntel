import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useResearchData } from '@/context/ResearchData';
import { fetchTrends } from '@/lib/researchApi';
import { useAsync } from '@/lib/useAsync';
import { formatNumber, formatPercent, formatSigned, titleCase } from '@/lib/format';
import { financialYearLabel, forecastChange, percentChange, totals } from '@/lib/summary';
import { RISK_LEVEL_COLORS } from '@/lib/constants';
import type { ResearchStation, RiskLevel } from '@/types/research';
import { RiskBadge } from '@/components/ui/Badge';
import { ErrorState, Panel, PanelSkeleton, Provenance, Skeleton } from '@/components/ui/States';
import { Sparkline } from '@/components/charts/charts';
import { StationRiskMap } from '@/components/map/StationRiskMap';
import { StationTable } from '@/components/station/StationTable';
import { TrendChart, YearChangeChart } from '@/components/analysis/TrendChart';
import { CategoryAnalysis } from '@/components/analysis/CategoryAnalysis';

type Band = 0 | 1 | 2;

const BAND_COLORS = [RISK_LEVEL_COLORS.Low, RISK_LEVEL_COLORS.Medium, RISK_LEVEL_COLORS.High];
const RISK_BAND: Record<RiskLevel, Band> = { Low: 0, Medium: 1, High: 2 };
const NO_DATA = '#8A93A0';
const LEVELS: RiskLevel[] = ['High', 'Medium', 'Low'];

function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? '—'
    : date.toLocaleString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function DashboardPage() {
  const { stations, model, error, reload } = useResearchData();
  const [params, setParams] = useSearchParams();
  const province = params.get('province') ?? '';

  const setProvince = useCallback(
    (value: string) =>
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (value) next.set('province', value);
          else next.delete('province');
          return next;
        },
        { replace: true },
      ),
    [setParams],
  );

  const [year, setYear] = useState<string | null>(null);
  const [band, setBand] = useState<Band | null>(null);
  const [selected, setSelected] = useState<string | null>(null);

  const trends = useAsync(() => fetchTrends(province ? { province } : {}), [province]);

  const provinces = useMemo(
    () => [...new Set((stations ?? []).map((s) => s.province).filter((p): p is string => Boolean(p)))].sort(),
    [stations],
  );
  const scoped = useMemo(() => (stations ?? []).filter((s) => !province || s.province === province), [stations, province]);

  const bandOf = useCallback(
    (s: ResearchStation): Band | null => (s.risk_level ? RISK_BAND[s.risk_level] : null),
    [],
  );
  const colorFor = useCallback((s: ResearchStation) => {
    const b = bandOf(s);
    return b === null ? NO_DATA : BAND_COLORS[b];
  }, [bandOf]);
  const detailFor = useCallback((s: ResearchStation) => `${s.risk_level ?? 'Unclassified'} risk`, []);

  const onMap = useMemo(() => scoped.filter((s) => band === null || bandOf(s) === band), [scoped, band, bandOf]);

  useEffect(() => {
    setBand(null);
    setSelected(null);
  }, [province]);

  if (error) {
    return <div className="page"><div className="panel"><ErrorState message={error} onRetry={reload} /></div></div>;
  }

  if (!stations || !model) {
    return (
      <div className="page" role="status" aria-label="Loading the intelligence overview">
        <Skeleton height={44} width={420} />
        <div className="kpi-grid">{[0, 1, 2, 3].map((i) => <Skeleton key={i} height={118} />)}</div>
        <Skeleton height={520} />
      </div>
    );
  }

  const latestYear = stations[0]?.latest_year ?? 0;
  const recordedLabel = financialYearLabel(latestYear);
  const forecastLabel = financialYearLabel(latestYear + 1);
  const scopeTotals = totals(scoped);
  const scopeName = province || 'South Africa';
  const forecastChangePct = percentChange(scopeTotals.recorded, scopeTotals.forecast);
  const located = scoped.filter((s) => s.latitude !== null && s.longitude !== null).length;

  const series = trends.data?.years ?? [];
  const yearOptions = series.map((y) => y.financial_year);
  const reportYear = year && yearOptions.includes(year) ? year : yearOptions[yearOptions.length - 1];
  const reportIndex = yearOptions.indexOf(reportYear);
  const report = series[reportIndex];
  const prior = series[reportIndex - 1];
  const reportChange = report && prior ? percentChange(prior.recorded, report.recorded) : null;

  const risers = scoped
    .filter((s) => (forecastChange(s) ?? 0) > 0)
    .sort((a, b) => (forecastChange(b) ?? 0) - (forecastChange(a) ?? 0))
    .slice(0, 7);
  const active = scoped.find((s) => s.station === selected) ?? null;
  const rated = scopeTotals.risk.Low + scopeTotals.risk.Medium + scopeTotals.risk.High;

  const bandLabels = [
    `Low, under ${formatNumber(model.risk_thresholds.q33)}`,
    `Medium, ${formatNumber(model.risk_thresholds.q33)} to ${formatNumber(model.risk_thresholds.q66)}`,
    `High, ${formatNumber(model.risk_thresholds.q66)} or more`,
  ];

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>Crime Intelligence Overview</h1>
          <p>Recorded crime and next-year forecasts for {formatNumber(scopeTotals.stations)} SAPS stations in {scopeName}.</p>
        </div>
        <div className="head-controls">
          <label className="field-label">
            Province
            <select className="field" value={province} onChange={(e) => setProvince(e.target.value)}>
              <option value="">All of South Africa</option>
              {provinces.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </label>
          <label className="field-label">
            Reporting year
            <select className="field" value={reportYear ?? ''} disabled={!yearOptions.length} onChange={(e) => setYear(e.target.value)}>
              {[...yearOptions].reverse().map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
          </label>
        </div>
      </header>
      <dl className="page-meta">
        <div><dt>Data source</dt><dd>SAPS annual station statistics, to {recordedLabel}</dd></div>
        <div><dt>Model last trained</dt><dd>{formatTimestamp(model.loaded_at)}</dd></div>
        <div><dt>Forecast year</dt><dd>{forecastLabel}</dd></div>
      </dl>

      <section className="kpi-grid" aria-label="Key figures">
        <article className="kpi">
          <header>Total recorded crimes <Provenance kind="observed" /></header>
          <div className="kpi-main">
            {report ? <strong>{formatNumber(report.recorded)}</strong> : <Skeleton height={30} width={130} />}
            {series.length > 1 && <Sparkline values={series.map((y) => y.recorded)} label="Recorded crime by year" color="#10203A" />}
          </div>
          <p>{reportYear}{reportChange !== null ? `, ${formatPercent(reportChange)} on the prior year` : ''}</p>
        </article>
        <article className="kpi">
          <header>Police stations <Provenance kind="observed" /></header>
          <div className="kpi-main"><strong>{formatNumber(scopeTotals.stations)}</strong></div>
          <p>{formatNumber(located)} have map coordinates</p>
        </article>
        <article className="kpi">
          <header>Highest-risk stations <Provenance kind="model" /></header>
          <div className="kpi-main"><strong>{formatNumber(scopeTotals.risk.High)}</strong></div>
          <p>{rated ? `${((scopeTotals.risk.High / rated) * 100).toFixed(1)}% of stations` : '—'}, forecast at {formatNumber(model.risk_thresholds.q66)} crimes or more</p>
        </article>
        <article className="kpi">
          <header>Forecast crime count <Provenance kind="model" /></header>
          <div className="kpi-main"><strong>{formatNumber(scopeTotals.forecast)}</strong></div>
          <p>{forecastLabel}, {formatPercent(forecastChangePct)} on {recordedLabel} recorded</p>
        </article>
      </section>

      <Panel
        title="Geographical intelligence"
        description={`${formatNumber(onMap.filter((s) => s.latitude !== null).length)} stations shown. Larger markers have a larger forecast. Select a marker for detail.`}
      >
        <div className="map-layout">
          <div className="map-frame">
            <StationRiskMap
              stations={onMap}
              selectedStation={selected}
              onSelectStation={setSelected}
              colorFor={colorFor}
              detailFor={detailFor}
              scope={province || undefined}
            />
            <div className="map-key" role="group" aria-label="Filter the map by band">
              <p>Forecast crimes</p>
              {[2, 1, 0].map((i) => (
                <button key={i} aria-pressed={band === i} onClick={() => setBand(band === i ? null : (i as Band))}>
                  <span style={{ background: BAND_COLORS[i] }} />
                  {bandLabels[i]}
                </button>
              ))}
            </div>
          </div>
          <aside className="map-side">
            {active ? (
              <div className="station-summary">
                <p className="muted small">{active.province ?? 'Province not recorded'}</p>
                <h3>{titleCase(active.station)}</h3>
                <p className="muted small">{titleCase(active.loc_mn)}</p>
                <dl>
                  <div><dt>Recorded {recordedLabel} <Provenance kind="observed" /></dt><dd>{formatNumber(active.latest_crime_count)}</dd></div>
                  <div><dt>Forecast {forecastLabel} <Provenance kind="model" /></dt><dd>{formatNumber(active.predicted_crime_count)}</dd></div>
                  <div><dt>Change</dt><dd>{formatSigned(forecastChange(active))}</dd></div>
                  <div><dt>Risk class</dt><dd><RiskBadge level={active.risk_level} /></dd></div>
                </dl>
                <Link className="btn btn-primary" to={`/stations/${encodeURIComponent(active.station)}`}>Open station intelligence</Link>
                <button className="btn btn-secondary" onClick={() => setSelected(null)}>Clear selection</button>
              </div>
            ) : (
              <>
                <h3 className="sub-head">Largest forecast increases</h3>
                <p className="muted small">{recordedLabel} recorded to {forecastLabel} forecast</p>
                {risers.length === 0 ? (
                  <p className="muted small note-gap">No increases are forecast in this selection.</p>
                ) : (
                  <ol className="rank-list">
                    {risers.map((s) => (
                      <li key={s.station}>
                        <button onClick={() => setSelected(s.station)}>
                          <span><b>{titleCase(s.station)}</b><small>{titleCase(s.loc_mn)}</small></span>
                          <strong className="up">{formatSigned(forecastChange(s))}</strong>
                        </button>
                      </li>
                    ))}
                  </ol>
                )}
              </>
            )}
          </aside>
        </div>
      </Panel>

      <div className="grid-2-1">
        <Panel title="Recorded crime and forecast" description={`${scopeName}: how recorded crime has moved, and how model output compares.`}>
          {trends.error ? <ErrorState message={trends.error} onRetry={trends.reload} /> : trends.data ? <TrendChart trends={trends.data} subject={scopeName} /> : <PanelSkeleton height={260} label="Loading trend" />}
        </Panel>
        <Panel title="Year-on-year change" description="Recorded crime against the prior year.">
          {trends.error ? <ErrorState message={trends.error} onRetry={trends.reload} /> : trends.data ? <YearChangeChart trends={trends.data} subject={scopeName} /> : <PanelSkeleton height={220} label="Loading change" />}
        </Panel>
      </div>

      <Panel
        title="Station risk distribution"
        description={`How ${scopeName}'s stations divide across the risk classes.`}
        note={
          <>
            Risk classes come from each station's forecasted crime count, compared with fixed thresholds taken from historical
            station totals in the training years. They describe expected recorded volume, not how dangerous a community or person is.
          </>
        }
      >
        <div className="risk-stack" role="img" aria-label={`${scopeTotals.risk.High} high, ${scopeTotals.risk.Medium} medium, ${scopeTotals.risk.Low} low`}>
          {LEVELS.map((level) => (
            <span key={level} style={{ width: `${rated ? (scopeTotals.risk[level] / rated) * 100 : 0}%`, background: RISK_LEVEL_COLORS[level] }} />
          ))}
        </div>
        <dl className="risk-rows">
          {LEVELS.map((level) => (
            <div key={level}>
              <dt><RiskBadge level={level} /></dt>
              <dd>
                <strong>{formatNumber(scopeTotals.risk[level])}</strong>{' '}
                <span className="muted">{rated ? `${((scopeTotals.risk[level] / rated) * 100).toFixed(1)}%` : '—'}</span>
              </dd>
              <dd className="muted small">
                {level === 'High' && `Forecast of ${formatNumber(model.risk_thresholds.q66)} crimes or more`}
                {level === 'Medium' && `Forecast of ${formatNumber(model.risk_thresholds.q33)} to ${formatNumber(model.risk_thresholds.q66)} crimes`}
                {level === 'Low' && `Forecast under ${formatNumber(model.risk_thresholds.q33)} crimes`}
              </dd>
            </div>
          ))}
        </dl>
      </Panel>

      <Panel title="Crime category analysis" description={`What makes up recorded crime in ${scopeName}, ${reportYear ?? recordedLabel}. Select a category to see its history.`}>
        <CategoryAnalysis scope={province ? { province } : {}} year={reportYear} subject={scopeName} />
      </Panel>

      <Panel title="Station intelligence" description="Search, sort and export. Select a station for its full analysis.">
        <StationTable stations={scoped} />
      </Panel>
    </div>
  );
}
