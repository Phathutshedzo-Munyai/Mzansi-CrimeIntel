import { useCallback, useEffect, useMemo, useState } from 'react';
import { fetchModelInfo, fetchStationList } from '@/lib/researchApi';
import type { ResearchModelInfo, ResearchStation } from '@/types/research';
import { formatNumber, formatPercent, formatSigned, titleCase } from '@/lib/format';
import { financialYearLabel, forecastChange, municipalRates, percentChange, terciles, totals } from '@/lib/summary';
import { RISK_LEVEL_COLORS } from '@/lib/constants';
import { Spinner } from '@/components/ui/Spinner';
import { Alert } from '@/components/ui/Alert';
import { StationRiskMap } from '@/components/map/StationRiskMap';
import { StationCard } from '@/components/station/StationCard';
import { useStationCard } from '@/components/station/useStationCard';
import './overview.css';

type Measure = 'volume' | 'rate';
type Band = 0 | 1 | 2;

const BAND_COLORS = [RISK_LEVEL_COLORS.Low, RISK_LEVEL_COLORS.Medium, RISK_LEVEL_COLORS.High];
const RISK_BAND = { Low: 0, Medium: 1, High: 2 } as const;
const NO_DATA = '#9A9EA4';

export function OverviewPage() {
  const [stations, setStations] = useState<ResearchStation[] | null>(null);
  const [modelInfo, setModelInfo] = useState<ResearchModelInfo | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [province, setProvince] = useState('');
  const [measure, setMeasure] = useState<Measure>('volume');
  const [band, setBand] = useState<Band | null>(null);

  useEffect(() => {
    Promise.all([fetchStationList(), fetchModelInfo()])
      .then(([stationList, info]) => {
        setStations(stationList);
        setModelInfo(info);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Could not load the station data.'));
  }, []);

  const provinces = useMemo(
    () => [...new Set((stations ?? []).map((s) => s.province).filter((p): p is string => Boolean(p)))].sort(),
    [stations],
  );

  // Rates are per municipality (see lib/summary.ts); bands are thirds of all
  // municipalities, so the colours mean the same whichever province is picked.
  const rates = useMemo(() => municipalRates(stations ?? []), [stations]);
  const rateCuts = useMemo(() => terciles([...rates.values()]), [rates]);
  const rateOf = useCallback((s: ResearchStation) => (s.loc_mn ? rates.get(s.loc_mn) ?? null : null), [rates]);

  const bandOf = useCallback(
    (s: ResearchStation): Band | null => {
      if (measure === 'volume') return s.risk_level ? RISK_BAND[s.risk_level] : null;
      const rate = rateOf(s);
      if (rate === null) return null;
      return rate < rateCuts[0] ? 0 : rate < rateCuts[1] ? 1 : 2;
    },
    [measure, rateCuts, rateOf],
  );

  const colorFor = useCallback((s: ResearchStation) => {
    const b = bandOf(s);
    return b === null ? NO_DATA : BAND_COLORS[b];
  }, [bandOf]);

  const detailFor = useCallback(
    (s: ResearchStation) =>
      measure === 'volume'
        ? `${s.risk_level ?? 'unrated'} risk`
        : `${titleCase(s.loc_mn)}: ${formatNumber(rateOf(s))} per 100k`,
    [measure, rateOf],
  );

  const inScope = useMemo(
    () =>
      (stations ?? []).filter(
        (s) => (!province || s.province === province) && (band === null || bandOf(s) === band),
      ),
    [stations, province, band, bandOf],
  );

  const term = search.trim().toLowerCase();
  const matches = useMemo(
    () =>
      term
        ? inScope
            .filter((s) => s.station.includes(term) || (s.loc_mn ?? '').includes(term))
            .sort((a, b) => a.station.localeCompare(b.station))
        : [],
    [inScope, term],
  );

  const risers = useMemo(
    () =>
      inScope
        .filter((s) => (forecastChange(s) ?? 0) > 0)
        .sort((a, b) => (forecastChange(b) ?? 0) - (forecastChange(a) ?? 0))
        .slice(0, 12),
    [inScope],
  );

  const listed = term ? matches : risers;
  const order = useMemo(() => listed.map((s) => s.station), [listed]);
  const { selected: selectedStation, open: openStation, cardProps } = useStationCard(order);

  if (error) return <Alert kind="error">{error}</Alert>;
  if (!stations || !modelInfo) return <Spinner label="Loading stations…" />;

  const latestYear = stations[0]?.latest_year ?? 0;
  const recordedLabel = financialYearLabel(latestYear);
  const forecastLabel = financialYearLabel(latestYear + 1);
  const national = totals(stations);
  const nationalChange = percentChange(national.recorded, national.forecast) ?? 0;
  const [testFrom, testTo] = modelInfo.test_metrics.test_year_range;

  const bandLabels =
    measure === 'volume'
      ? [
          `Low, under ${formatNumber(modelInfo.risk_thresholds.q33)}`,
          `Medium, ${formatNumber(modelInfo.risk_thresholds.q33)}–${formatNumber(modelInfo.risk_thresholds.q66)}`,
          `High, over ${formatNumber(modelInfo.risk_thresholds.q66)}`,
        ]
      : [`Under ${formatNumber(rateCuts[0])}`, `${formatNumber(rateCuts[0])}–${formatNumber(rateCuts[1])}`, `Over ${formatNumber(rateCuts[1])}`];

  return (
    <div className="overview">
      <section className="lede">
        <h1>Crime forecast by police station</h1>
        <p className="lede-sub">
          Recorded crime at {formatNumber(national.stations)} SAPS stations up to {recordedLabel}, and the model's
          forecast for {forecastLabel}.
        </p>

        <dl className="figures">
          <div>
            <dt>Recorded, {recordedLabel}</dt>
            <dd>{formatNumber(national.recorded)}</dd>
          </div>
          <div>
            <dt>Forecast, {forecastLabel}</dt>
            <dd>{formatNumber(national.forecast)}</dd>
            <p>{formatPercent(nationalChange)} on {recordedLabel}</p>
          </div>
          <div>
            <dt>Stations forecast to rise</dt>
            <dd>{formatNumber(national.rising)}</dd>
          </div>
          <div>
            <dt>Average error per station</dt>
            <dd>±{formatNumber(modelInfo.test_metrics.random_forest.mae)}</dd>
            <p>crimes, when tested on {financialYearLabel(testFrom)}–{financialYearLabel(testTo)}</p>
          </div>
        </dl>
      </section>

      <section className="explore" aria-label="Station map">
        <div className="explore-bar">
          <input
            type="search"
            className="explore-search"
            placeholder="Find a station or municipality"
            aria-label="Find a station or municipality"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select className="field" value={province} onChange={(e) => setProvince(e.target.value)} aria-label="Province">
            <option value="">South Africa</option>
            {provinces.map((p) => (
              <option key={p} value={p}>{p}</option>
            ))}
          </select>
          <div className="segmented" role="group" aria-label="Colour stations by">
            <button aria-pressed={measure === 'volume'} onClick={() => { setMeasure('volume'); setBand(null); }}>
              Risk level
            </button>
            <button aria-pressed={measure === 'rate'} onClick={() => { setMeasure('rate'); setBand(null); }}>
              Per 100k residents
            </button>
          </div>
        </div>

        <div className="explore-grid">
          <div className="map-wrap">
            <StationRiskMap
              stations={inScope}
              selectedStation={selectedStation}
              onSelectStation={openStation}
              colorFor={colorFor}
              detailFor={detailFor}
            />
            <div className="map-key">
              <p className="map-key-title">
                {measure === 'volume' ? 'Forecast crimes' : 'Municipal forecast per 100k residents'}
              </p>
              {bandLabels.map((label, i) => (
                <button
                  key={label}
                  className="map-key-item"
                  aria-pressed={band === i}
                  onClick={() => setBand(band === i ? null : (i as Band))}
                >
                  <span className="dot" style={{ background: BAND_COLORS[i] }} />
                  {label}
                </button>
              ))}
              <p className="map-key-note">Dot size follows the forecast count.</p>
            </div>
          </div>

          <aside className="ranking">
            {term ? (
              <h2>{matches.length === 1 ? '1 match' : `${formatNumber(matches.length)} matches`}</h2>
            ) : (
              <>
                <h2>Largest forecast increases</h2>
                <p className="muted small">
                  {province || 'All provinces'}, {recordedLabel} to {forecastLabel}
                </p>
              </>
            )}
            <ol className={`ranking-list ${term ? 'ranking-list--plain' : ''}`}>
              {listed.slice(0, 60).map((s) => {
                const change = forecastChange(s);
                return (
                  <li key={s.station}>
                    <button className={selectedStation === s.station ? 'active' : ''} onClick={() => openStation(s.station)}>
                      <span className="ranking-name">
                        {titleCase(s.station)}
                        <small>{titleCase(s.loc_mn)}</small>
                      </span>
                      {term ? (
                        <span className="ranking-figure">
                          <span className="dot" style={{ background: colorFor(s) }} /> {formatNumber(s.predicted_crime_count)}
                        </span>
                      ) : (
                        <span className="ranking-figure">
                          <strong className="up">{formatSigned(change)}</strong>
                          <small>{formatPercent(percentChange(s.latest_crime_count, s.predicted_crime_count ?? 0), 0)}</small>
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ol>
            {listed.length === 0 && (
              <p className="ranking-empty">{term ? 'No station by that name here.' : 'No increases forecast in this selection.'}</p>
            )}
            {measure === 'rate' && (
              <p className="ranking-note">
                Rates are for the whole local municipality: forecast crime at all its stations per 100,000 residents.
                Every station in a municipality shares its colour.
              </p>
            )}
          </aside>
        </div>
      </section>

      {cardProps && <StationCard {...cardProps} stations={stations} thresholds={modelInfo.risk_thresholds} />}
    </div>
  );
}
