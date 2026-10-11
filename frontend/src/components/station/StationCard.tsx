import { useEffect, useRef, useState } from 'react';
import { fetchStationForecast, fetchStationHistory } from '@/lib/researchApi';
import type { ResearchPrediction, ResearchStation, ResearchStationHistory } from '@/types/research';
import { formatNumber, shortFinancialYear, titleCase } from '@/lib/format';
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
  onClose: () => void;
  /** Step through the list the station was picked from; omitted at the ends. */
  onPrev?: () => void;
  onNext?: () => void;
  /** e.g. "12 of 340" -- where this station sits in that list. */
  position?: string;
}

// Everything about one station in a single modal card, so the user never has
// to scroll past the map to find the forecast. Uses a native <dialog> so it
// sits above the Leaflet map, traps focus and closes on Esc for free.
export function StationCard({ station, stations, onClose, onPrev, onNext, position }: StationCardProps) {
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
      .catch(() => !cancelled && setHistoryError('We could not load the station information at this time.'));

    fetchStationForecast(station)
      .then((data) => !cancelled && setPrediction(data))
      .catch(() => !cancelled && setPredictionError('The latest forecast could not be retrieved.'));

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
  const change =
    prediction && prediction.last_actual_crime_count > 0
      ? (prediction.predicted_crime_count - prediction.last_actual_crime_count) / prediction.last_actual_crime_count
      : null;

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
            <h2 id="station-card-title" className="station-name">{titleCase(station)}</h2>
            <p className="station-location">
              {location ? `${titleCase(location.loc_mn)} · ${location.province ?? 'Province unknown'}` : ' '}
            </p>
          </div>
          <div className="sc-header-actions">
            {prediction && <span className="sc-risk"><RiskBadge level={prediction.risk_level} /> risk</span>}
            <button className="sc-icon-btn" onClick={onClose} aria-label="Close">×</button>
          </div>
        </header>

        {predictionError ? (
          <Alert kind="error">Forecast unavailable. {predictionError}</Alert>
        ) : prediction ? (
          <div className="sc-stats">
            <div className="sc-stat sc-stat--primary">
              <div className="metric-label">Forecast {shortFinancialYear(prediction.target_financial_year)}</div>
              <div className="metric-value--large">{formatNumber(prediction.predicted_crime_count)}</div>
              <div className="metric-caption">expected recorded crimes</div>
            </div>
            <div className="sc-stat">
              <div className="metric-label">Actual {shortFinancialYear(prediction.last_actual_financial_year)}</div>
              <div className="metric-value">{formatNumber(prediction.last_actual_crime_count)}</div>
              <div className="metric-caption">previous year</div>
            </div>
            <div className="sc-stat">
              <div className="metric-label">Change</div>
              <div className={`metric-value ${change === null ? '' : change > 0 ? 'sc-up' : 'sc-down'}`}>
                {change === null ? '—' : `${change > 0 ? '▲' : '▼'} ${formatNumber(Math.abs(change) * 100, 1)}%`}
              </div>
              <div className="metric-caption">vs previous year</div>
            </div>
            <div className="sc-stat">
              <div className="metric-label">Rate per 100k</div>
              <div className="metric-value">{formatNumber(prediction.info.predicted_crime_rate_per_100k, 0)}</div>
              <div className="metric-caption">forecast, by population</div>
            </div>
          </div>
        ) : (
          <div className="sc-stats sc-stats--loading"><Spinner label="Loading forecast…" /></div>
        )}

        <div className="sc-body">
          <section className="sc-section">
            <h3>Crime trend</h3>
            <p className="muted small">Total recorded crime by financial year</p>
            {historyError ? (
              <Alert kind="error">Station data unavailable. {historyError}</Alert>
            ) : history ? (
              <CrimeTrendChart history={history.history} />
            ) : (
              <Spinner label="Loading history…" />
            )}
          </section>

          <section className="sc-section">
            <h3>At a glance</h3>
            {prediction || history ? (
              <ul className="sc-facts">
                {prediction && <li>{riskReason(prediction)}</li>}
                {rankingLines(stations, station).map((line) => <li key={line}>{line}</li>)}
                {history && trendLines(history.history).map((line) => <li key={line}>{line}</li>)}
              </ul>
            ) : (
              !predictionError && <Spinner label="Loading…" />
            )}
          </section>
        </div>

        {prediction && (
          <div className={`sc-attention sc-attention--${prediction.risk_level.toLowerCase()}`}>
            <div className="metric-label">Recommended attention</div>
            <p>{prediction.recommended_attention}</p>
          </div>
        )}

        {(onPrev || onNext) && (
          <footer className="sc-footer">
            <button className="btn btn-secondary" onClick={onPrev} disabled={!onPrev}>← Previous</button>
            {position && <span className="muted small">{position}</span>}
            <button className="btn btn-secondary" onClick={onNext} disabled={!onNext}>Next →</button>
          </footer>
        )}
      </div>
    </dialog>
  );
}
