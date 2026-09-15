import { useEffect, useState } from 'react';
import { fetchStationForecast, fetchStationHistory } from '@/lib/researchApi';
import type { ResearchPrediction, ResearchStationHistory } from '@/types/research';
import { formatNumber, shortFinancialYear, titleCase } from '@/lib/format';
import { Card } from '@/components/ui/Card';
import { RiskBadge } from '@/components/ui/Badge';
import { Spinner } from '@/components/ui/Spinner';
import { Alert } from '@/components/ui/Alert';
import { CrimeTrendChart } from '@/components/charts/CrimeTrendChart';
import './station.css';

export function StationPanel({ station }: { station: string }) {
  const [history, setHistory] = useState<ResearchStationHistory | null>(null);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [prediction, setPrediction] = useState<ResearchPrediction | null>(null);
  const [predictionError, setPredictionError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setHistory(null);
    setHistoryError(null);
    setPrediction(null);
    setPredictionError(null);

    fetchStationHistory(station)
      .then((data) => !cancelled && setHistory(data))
      .catch(() => !cancelled && setHistoryError('We could not load the station information at this time.'));

    fetchStationForecast(station)
      .then((data) => !cancelled && setPrediction(data))
      .catch(() => !cancelled && setPredictionError('The latest forecast could not be retrieved.'))
      .finally(() => !cancelled && setLoading(false));

    return () => {
      cancelled = true;
    };
  }, [station]);

  if (loading && !history && !historyError) {
    return (
      <Card>
        <Spinner label="Loading station…" />
      </Card>
    );
  }

  return (
    <div className="station-panel">
      <Card>
        <h2 className="station-name">{titleCase(station)}</h2>
        {history ? (
          <p className="station-location">
            {titleCase(history.loc_mn)}
            <br />
            {history.province ?? 'Province unknown'}
          </p>
        ) : (
          <p className="station-location muted">Location unavailable</p>
        )}

        {historyError && <Alert kind="error">Station data unavailable. {historyError}</Alert>}

        {predictionError ? (
          <Alert kind="error">Forecast unavailable. {predictionError}</Alert>
        ) : prediction ? (
          <div className="station-metrics">
            <div>
              <div className="metric-label">Risk level</div>
              <div className="metric-value"><RiskBadge level={prediction.risk_level} /></div>
            </div>
            <div>
              <div className="metric-label">Crime forecast</div>
              <div className="metric-value metric-value--large">{formatNumber(prediction.predicted_crime_count)}</div>
              <div className="metric-caption">
                Expected recorded crimes for {shortFinancialYear(prediction.target_financial_year)}
              </div>
            </div>
            <div>
              <div className="metric-label">Previous year</div>
              <div className="metric-value">{formatNumber(prediction.last_actual_crime_count)}</div>
              <div className="metric-caption">{shortFinancialYear(prediction.last_actual_financial_year)}</div>
            </div>
          </div>
        ) : (
          <Spinner label="Loading forecast…" />
        )}
      </Card>

      {history && history.history.length > 0 && (
        <Card>
          <h3>Crime trend</h3>
          <p className="muted small">Total recorded crime by financial year</p>
          <CrimeTrendChart history={history.history} />
        </Card>
      )}

      {prediction && (
        <Card>
          <h3>Key contributing factors</h3>
          <p className="muted small">Historical crime patterns that contributed most strongly to this station's forecast.</p>
          <div className="drivers">
            {prediction.drivers.slice(0, 5).map((d) => (
              <div className="driver-row" key={d.feature}>
                <span className="driver-name">{d.feature}</span>
                <span className="driver-bar-bg">
                  <span className="driver-bar" style={{ width: `${Math.min(d.contribution * 100, 100)}%` }} />
                </span>
              </div>
            ))}
          </div>
        </Card>
      )}

      {prediction && (
        <Card>
          <h3>Recommended attention</h3>
          <p>{prediction.recommended_attention}</p>
        </Card>
      )}
    </div>
  );
}
