import { useEffect, useState } from 'react';
import { fetchStations } from '@/lib/api';
import type { Station } from '@/types';
import { Card } from '@/components/ui/Card';
import { Spinner } from '@/components/ui/Spinner';
import { Alert } from '@/components/ui/Alert';

/**
 * Phase 2 placeholder: proves the full round trip (Supabase read -> typed
 * data -> rendered UI) so later phases can build the real stats/trends/map
 * dashboard on a scaffold that's already known to work end to end.
 */
export function DashboardPage() {
  const [stations, setStations] = useState<Station[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchStations()
      .then(setStations)
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load stations.'));
  }, []);

  if (error) return <Alert kind="error">{error}</Alert>;
  if (!stations) return <Spinner label="Loading stations…" />;

  return (
    <Card>
      <h2>Dashboard scaffold</h2>
      <p>
        Connected to Supabase successfully. <strong>{stations.length}</strong> station(s) currently in the database.
      </p>
      <p style={{ color: '#64748B', fontSize: '0.85rem' }}>
        Full dashboard (stats, trends, category breakdown, province comparison, top-risk stations) is built in Phase 3.
      </p>
    </Card>
  );
}
