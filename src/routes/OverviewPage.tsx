import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { fetchModelInfo, fetchStationList } from '@/lib/researchApi';
import type { ResearchModelInfo, ResearchStation, RiskLevel } from '@/types/research';
import { formatNumber, titleCase } from '@/lib/format';
import { Card } from '@/components/ui/Card';
import { Spinner } from '@/components/ui/Spinner';
import { Alert } from '@/components/ui/Alert';
import { StationRiskMap } from '@/components/map/StationRiskMap';
import { StationPanel } from '@/components/station/StationPanel';
import './overview.css';

export function OverviewPage() {
  const [stations, setStations] = useState<ResearchStation[] | null>(null);
  const [modelInfo, setModelInfo] = useState<ResearchModelInfo | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [provinceFilter, setProvinceFilter] = useState('');
  const [riskFilter, setRiskFilter] = useState<RiskLevel | ''>('');
  const [searchParams] = useSearchParams();
  const [selectedStation, setSelectedStation] = useState<string | null>(searchParams.get('station'));

  useEffect(() => {
    Promise.all([fetchStationList(), fetchModelInfo()])
      .then(([stationList, info]) => {
        setStations(stationList);
        setModelInfo(info);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Could not load the national overview.'));
  }, []);

  const provinces = useMemo(() => {
    if (!stations) return [];
    return [...new Set(stations.map((s) => s.province).filter((p): p is string => Boolean(p)))].sort();
  }, [stations]);

  const filtered = useMemo(() => {
    if (!stations) return [];
    const term = search.trim().toLowerCase();
    return stations.filter((s) => {
      if (term && !s.station.includes(term) && !(s.loc_mn ?? '').includes(term)) return false;
      if (provinceFilter && s.province !== provinceFilter) return false;
      if (riskFilter && s.risk_level !== riskFilter) return false;
      return true;
    });
  }, [stations, search, provinceFilter, riskFilter]);

  if (error) return <Alert kind="error">{error}</Alert>;
  if (!stations || !modelInfo) return <Spinner label="Loading national overview…" />;

  const dist = modelInfo.risk_distribution;
  const latestYear = stations[0]?.latest_year;

  return (
    <div className="overview">
      <div className="summary-bar">
        <div className="summary-item">
          <div className="summary-value">{formatNumber(stations.length)}</div>
          <div className="summary-label">Police stations</div>
        </div>
        <div className="summary-divider" />
        <div className="summary-item">
          <div className="summary-value risk-high">{formatNumber(dist.High.count)}</div>
          <div className="summary-label">High risk</div>
        </div>
        <div className="summary-divider" />
        <div className="summary-item">
          <div className="summary-value risk-medium">{formatNumber(dist.Medium.count)}</div>
          <div className="summary-label">Medium risk</div>
        </div>
        <div className="summary-divider" />
        <div className="summary-item">
          <div className="summary-value risk-low">{formatNumber(dist.Low.count)}</div>
          <div className="summary-label">Low risk</div>
        </div>
        <div className="summary-divider" />
        <div className="summary-item">
          <div className="summary-value">{latestYear ? `${latestYear}/${String(latestYear + 1).slice(2)}` : '—'}</div>
          <div className="summary-label">Latest data</div>
        </div>
      </div>

      <div className="overview-body">
        <Card className="station-finder">
          <input
            className="station-search"
            placeholder="Search station or municipality…"
            value={search}
            onChange={(e) => setSearch(e.target.value.toLowerCase())}
          />
          <div className="finder-filters">
            <select value={provinceFilter} onChange={(e) => setProvinceFilter(e.target.value)}>
              <option value="">All provinces</option>
              {provinces.map((p) => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>
            <select value={riskFilter} onChange={(e) => setRiskFilter(e.target.value as RiskLevel | '')}>
              <option value="">All risk levels</option>
              <option value="Low">Low</option>
              <option value="Medium">Medium</option>
              <option value="High">High</option>
            </select>
          </div>
          <div className="finder-list">
            {filtered.slice(0, 400).map((s) => (
              <button
                key={s.station}
                className={`finder-row ${selectedStation === s.station ? 'active' : ''}`}
                onClick={() => setSelectedStation(s.station)}
              >
                <span className={`finder-dot risk-dot-${(s.risk_level ?? 'neutral').toLowerCase()}`} />
                <span className="finder-name">{titleCase(s.station)}</span>
              </button>
            ))}
            {filtered.length === 0 && <p className="muted small" style={{ padding: '0.5rem' }}>No stations match.</p>}
          </div>
        </Card>

        <Card className="map-card">
          <div className="map-legend">
            <span className="legend-title">Risk level</span>
            <span className="legend-item"><span className="legend-dot risk-dot-low" /> Low</span>
            <span className="legend-item"><span className="legend-dot risk-dot-medium" /> Medium</span>
            <span className="legend-item"><span className="legend-dot risk-dot-high" /> High</span>
          </div>
          <div className="map-container">
            <StationRiskMap stations={filtered} selectedStation={selectedStation} onSelectStation={setSelectedStation} />
          </div>
        </Card>
      </div>

      {selectedStation ? (
        <StationPanel station={selectedStation} />
      ) : (
        <Card>
          <p className="muted">Select a station on the map or from the list to see its forecast and risk level.</p>
        </Card>
      )}
    </div>
  );
}
