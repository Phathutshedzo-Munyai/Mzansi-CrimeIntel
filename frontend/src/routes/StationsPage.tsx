import { useEffect, useMemo, useState } from 'react';
import { fetchStationList } from '@/lib/researchApi';
import type { ResearchStation } from '@/types/research';
import { formatNumber, titleCase } from '@/lib/format';
import { Card } from '@/components/ui/Card';
import { RiskBadge } from '@/components/ui/Badge';
import { Spinner } from '@/components/ui/Spinner';
import { Alert } from '@/components/ui/Alert';
import { StationCard } from '@/components/station/StationCard';
import { useStationCard } from '@/components/station/useStationCard';
import './tables.css';

export function StationsPage() {
  const [stations, setStations] = useState<ResearchStation[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  useEffect(() => {
    fetchStationList()
      .then(setStations)
      .catch((err) => setError(err instanceof Error ? err.message : 'Could not load station data.'));
  }, []);

  const filtered = useMemo(() => {
    if (!stations) return [];
    const term = search.trim().toLowerCase();
    const list = term
      ? stations.filter((s) => s.station.includes(term) || (s.loc_mn ?? '').includes(term))
      : stations;
    return [...list].sort((a, b) => a.station.localeCompare(b.station));
  }, [stations, search]);

  const order = useMemo(() => filtered.map((s) => s.station), [filtered]);
  const { selected, open, cardProps } = useStationCard(order);

  if (error) return <Alert kind="error">{error}</Alert>;
  if (!stations) return <Spinner label="Loading stations…" />;

  return (
    <Card>
      <p className="muted small">{formatNumber(stations.length)} police stations. Click a station to open its forecast card.</p>
      <input
        className="table-search"
        placeholder="Search station or municipality…"
        value={search}
        onChange={(e) => setSearch(e.target.value.toLowerCase())}
      />
      <table className="data-table">
        <thead>
          <tr>
            <th>Station</th>
            <th>Municipality</th>
            <th>Province</th>
            <th>Risk level</th>
          </tr>
        </thead>
        <tbody>
          {filtered.slice(0, 500).map((s) => (
            <tr key={s.station} className={`clickable-row ${selected === s.station ? 'active' : ''}`} onClick={() => open(s.station)}>
              <td>
                <button className="row-link">{titleCase(s.station)}</button>
              </td>
              <td>{titleCase(s.loc_mn)}</td>
              <td>{s.province ?? '—'}</td>
              <td><RiskBadge level={s.risk_level} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      {filtered.length > 500 && <p className="muted small">Showing the first 500 of {formatNumber(filtered.length)} matching stations.</p>}
      {cardProps && <StationCard {...cardProps} stations={stations} />}
    </Card>
  );
}
