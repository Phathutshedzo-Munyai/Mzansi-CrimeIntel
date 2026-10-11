import { useEffect, useMemo, useState } from 'react';
import { fetchModelInfo, fetchStationList } from '@/lib/researchApi';
import type { ResearchModelInfo, ResearchStation, RiskLevel } from '@/types/research';
import { formatNumber, titleCase } from '@/lib/format';
import { Card } from '@/components/ui/Card';
import { Spinner } from '@/components/ui/Spinner';
import { Alert } from '@/components/ui/Alert';
import { StationRiskMap } from '@/components/map/StationRiskMap';
import { StationCard } from '@/components/station/StationCard';
import { useStationCard } from '@/components/station/useStationCard';
import './overview.css';

export function OverviewPage() {
  const [stations, setStations] = useState<ResearchStation[] | null>(null);
  const [modelInfo, setModelInfo] = useState<ResearchModelInfo | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [provinceFilter, setProvinceFilter] = useState('');
  const [riskFilter, setRiskFilter] = useState<RiskLevel | ''>('');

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

  const order = useMemo(() => filtered.map((s) => s.station), [filtered]);
  const { selected: selectedStation, open: openStation, cardProps } = useStationCard(order);

  if (error) return <Alert kind="error">{error}</Alert>;
  if (!stations || !modelInfo) return <Spinner label="Loading national overview…" />;

  const dist = modelInfo.risk_distribution;
  const latestYear = stations[0]?.latest_year;

  return (
    <div className="overview">
      <div className="kpi-row">
        <div className="kpi">
          <div className="kpi-label">Police stations</div>
          <div className="kpi-value">{formatNumber(stations.length)}</div>
          <div className="kpi-caption">Latest data {latestYear ? `${latestYear}/${String(latestYear + 1).slice(2)}` : '—'}</div>
        </div>
        {(['High', 'Medium', 'Low'] as const).map((level) => (
          <button
            key={level}
            className={`kpi kpi--risk kpi--${level.toLowerCase()} ${riskFilter === level ? 'active' : ''}`}
            onClick={() => setRiskFilter(riskFilter === level ? '' : level)}
            aria-pressed={riskFilter === level}
          >
            <div className="kpi-label">{level} risk</div>
            <div className="kpi-value">{formatNumber(dist[level].count)}</div>
            <div className="kpi-meter"><span style={{ width: `${dist[level].percentage}%` }} /></div>
            <div className="kpi-caption">
              {formatNumber(dist[level].percentage, 0)}% of stations · {riskFilter === level ? 'click to clear' : 'click to filter'}
            </div>
          </button>
        ))}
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
                onClick={() => openStation(s.station)}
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
            <span className="legend-hint">Click a station to open its forecast card</span>
            <span className="legend-title">Risk level</span>
            <span className="legend-item"><span className="legend-dot risk-dot-low" /> Low</span>
            <span className="legend-item"><span className="legend-dot risk-dot-medium" /> Medium</span>
            <span className="legend-item"><span className="legend-dot risk-dot-high" /> High</span>
          </div>
          <div className="map-container">
            <StationRiskMap stations={filtered} selectedStation={selectedStation} onSelectStation={openStation} />
          </div>
        </Card>
      </div>

      {cardProps && <StationCard {...cardProps} stations={stations} />}
    </div>
  );
}
