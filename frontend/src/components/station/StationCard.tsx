import { useEffect, useRef, useState } from 'react';
import { fetchStationForecast, fetchStationHistory } from '@/lib/researchApi';
import type { ResearchPrediction, ResearchStation, ResearchStationHistory } from '@/types/research';
import { formatNumber, formatPercent, shortFinancialYear, titleCase } from '@/lib/format';
import { municipalRates, percentChange } from '@/lib/summary';
import { RiskBadge } from '@/components/ui/Badge';
import { Spinner } from '@/components/ui/Spinner';
import { Alert } from '@/components/ui/Alert';
import { CrimeTrendChart } from '@/components/charts/CrimeTrendChart';
import { rankingLines, riskReason, trendLines } from '@/lib/stationInsights';
import './station.css';

interface StationCardProps {
  station: string;
  /** All stations, for the provincial/national ranking. */
  stations: ResearchStation[];
  /** Risk cut-offs, drawn on the trend chart. */
  thresholds?: { q33: number; q66: number };
  onClose: () => void;
  /** Step through the list the station was picked from; omitted at the ends. */
  onPrev?: () => void;
  onNext?: () => void;
  /** e.g. "12 of 340" -- where this station sits in that list. */
  position?: string;
}

// Everything about one station in a single modal card. Uses a native <dialog>
// so it sits above the Leaflet map, traps focus and closes on Esc for free.
export function StationCard({ station, stations, thresholds, onClose, onPrev, onNext, position }: StationCardProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [history, setHistory] = useState<ResearchStationHistory | null>(null);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [prediction, setPrediction] = useState<ResearchPrediction | null>(null);
  const [predictionError, setPredictionError] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  useEffect(() => {
    let cancelled = false;
    setHistory(null);
    setHistoryError(null);
    setPrediction(null);
    setPredictionError(null);

    fetchStationHistory(station)
      .then((data) => !cancelled && setHistory(data))
      .catch(() => !cancelled && setHistoryError('The recorded figures for this station did not load.'));

    fetchStationForecast(station)
      .then((data) => !cancelled && setPrediction(data))
      .catch(() => !cancelled && setPredictionError('The forecast for this station did not load.'));

    return () => {
      cancelled = true;
    };
  }, [station]);

  // Left/right arrow keys step between stations while the card is open.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'ArrowLeft' && onPrev) onPrev();
      if (e.key === 'ArrowRight' && onNext) onNext();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onPrev, onNext]);

  const location = history ?? prediction;
  const change = prediction ? percentChange(prediction.last_actual_crime_count, prediction.predicted_crime_count) : null;
  const t = thresholds ?? (prediction ? { q33: prediction.q33, q66: prediction.q66 } : undefined);

  return (
    <dialog
      ref={dialogRef}
      className="station-dialog"
      aria-labelledby="station-card-title"
      onClose={onClose}
      // A click on the dialog element itself (not its content) is a backdrop click.
      onClick={(e) => e.target === dialogRef.current && onClose()}
    >
      <div className="station-card">
        <header className="sc-header">
          <div>
            <p className="kicker">{location?.province ?? ' '}</p>
            <h2 id="station-card-title" className="station-name">{titleCase(station)}</h2>
            <p className="station-location">
              {location
                ? location.dc_mn && location.dc_mn !== location.loc_mn
                  ? `${titleCase(location.loc_mn)} · ${titleCase(location.dc_mn)} district`
                  : `${titleCase(location.loc_mn)} metro`
                : ' '}
            </p>
          </div>
          <button className="sc-close" onClick={onClose} aria-label="Close">
            <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden><path d="M3 3l10 10M13 3L3 13" stroke="currentColor" strokeWidth="1.6" /></svg>
          </button>
        </header>

        {predictionError ? (
          <Alert kind="error">{predictionError}</Alert>
        ) : prediction ? (
          <dl className="sc-stats">
            <div>
              <dt>Forecast, {shortFinancialYear(prediction.target_financial_year)}</dt>
              <dd className="sc-stat-lead">{formatNumber(prediction.predicted_crime_count)}</dd>
            </div>
            <div>
              <dt>Recorded, {shortFinancialYear(prediction.last_actual_financial_year)}</dt>
              <dd>{formatNumber(prediction.last_actual_crime_count)}</dd>
            </div>
            <div>
              <dt>Change</dt>
              <dd className={change === null ? '' : change > 0 ? 'up' : 'down'}>{formatPercent(change)}</dd>
            </div>
            <div>
              <dt>Municipality, per 100k</dt>
              <dd>{formatNumber(prediction.loc_mn ? municipalRates(stations).get(prediction.loc_mn) : null, 0)}</dd>
            </div>
            <div>
              <dt>Risk level</dt>
              <dd><RiskBadge level={prediction.risk_level} /></dd>
            </div>
          </dl>
        ) : (
          <div className="sc-stats sc-stats--loading"><Spinner label="Loading forecast…" /></div>
        )}

        <div className="sc-body">
          <section>
            <h3>Recorded crime by year</h3>
            {historyError ? (
              <Alert kind="error">{historyError}</Alert>
            ) : history ? (
              <CrimeTrendChart
                history={history.history}
                thresholds={t}
                forecast={prediction ? { financialYear: prediction.target_financial_year, value: prediction.predicted_crime_count } : undefined}
              />
            ) : (
              <Spinner label="Loading history…" />
            )}
            <p className="sc-chart-key">
              <span className="sc-key-line" /> Recorded
              <span className="sc-key-forecast" /> Forecast
              <span className="sc-key-threshold" /> Risk cut-off
            </p>
          </section>

          <section>
            <h3>In context</h3>
            {prediction || history ? (
              <ul className="sc-facts">
                {prediction && <li>{riskReason(prediction)}</li>}
                {rankingLines(stations, station).map((line) => <li key={line}>{line}</li>)}
                {history && trendLines(history.history).map((line) => <li key={line}>{line}</li>)}
              </ul>
            ) : (
              !predictionError && <Spinner label="Loading…" />
            )}
            {prediction && (
              <div className={`sc-attention sc-attention--${prediction.risk_level.toLowerCase()}`}>
                <h4>Suggested response</h4>
                <p>{prediction.recommended_attention}</p>
              </div>
            )}
          </section>
        </div>

        {(onPrev || onNext) && (
          <footer className="sc-footer">
            <button className="sc-step" onClick={onPrev} disabled={!onPrev}>← Previous</button>
            {position && <span className="muted small">{position}</span>}
            <button className="sc-step" onClick={onNext} disabled={!onNext}>Next →</button>
          </footer>
        )}
      </div>
    </dialog>
  );
}
