import { useEffect, useMemo, useState } from 'react';
import { fetchStationList } from '@/lib/researchApi';
import type { ResearchStation } from '@/types/research';
import { formatNumber } from '@/lib/format';
import { Card } from '@/components/ui/Card';
import { Spinner } from '@/components/ui/Spinner';
import { Alert } from '@/components/ui/Alert';
import './tables.css';

export function ProvincesPage() {
  const [stations, setStations] = useState<ResearchStation[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchStationList()
      .then(setStations)
      .catch((err) => setError(err instanceof Error ? err.message : 'Could not load province data.'));
  }, []);

  const rows = useMemo(() => {
    if (!stations) return [];
    const byProvince = new Map<string, { total: number; low: number; medium: number; high: number }>();
    for (const s of stations) {
      const key = s.province ?? 'Unmapped';
      const entry = byProvince.get(key) ?? { total: 0, low: 0, medium: 0, high: 0 };
      entry.total += 1;
      if (s.risk_level === 'Low') entry.low += 1;
      if (s.risk_level === 'Medium') entry.medium += 1;
      if (s.risk_level === 'High') entry.high += 1;
      byProvince.set(key, entry);
    }
    return [...byProvince.entries()].sort((a, b) => b[1].total - a[1].total);
  }, [stations]);

  if (error) return <Alert kind="error">{error}</Alert>;
  if (!stations) return <Spinner label="Loading provinces…" />;

  return (
    <Card>
      <h2>Provinces</h2>
      <p className="muted small">Station counts and risk levels by province.</p>
      <table className="data-table">
        <thead>
          <tr>
            <th>Province</th>
            <th>Stations</th>
            <th>High risk</th>
            <th>Medium risk</th>
            <th>Low risk</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([province, r]) => (
            <tr key={province}>
              <td>{province}</td>
              <td>{formatNumber(r.total)}</td>
              <td className="risk-high">{formatNumber(r.high)}</td>
              <td className="risk-medium">{formatNumber(r.medium)}</td>
              <td className="risk-low">{formatNumber(r.low)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}
