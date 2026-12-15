import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useResearchData } from '@/context/ResearchData';
import { formatNumber } from '@/lib/format';
import { StationTable } from '@/components/station/StationTable';
import { ErrorState, PanelSkeleton } from '@/components/ui/States';

export function StationsPage() {
  const { stations, error, reload } = useResearchData();
  const [params, setParams] = useSearchParams();
  const province = params.get('province') ?? '';

  const provinces = useMemo(
    () => [...new Set((stations ?? []).map((s) => s.province).filter((p): p is string => Boolean(p)))].sort(),
    [stations],
  );
  const scoped = useMemo(() => (stations ?? []).filter((s) => !province || s.province === province), [stations, province]);

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>Stations</h1>
          <p>{stations ? `${formatNumber(stations.length)} SAPS police stations, with recorded crime and the model's forecast.` : 'SAPS police stations, with recorded crime and the model\'s forecast.'}</p>
        </div>
      </header>
      <section className="panel" aria-label="Station table">
        <div className="panel-body">
          {error ? (
            <ErrorState message={error} onRetry={reload} />
          ) : !stations ? (
            <PanelSkeleton height={480} label="Loading stations" />
          ) : (
            <StationTable
              stations={scoped}
              pageSize={25}
              provinces={provinces}
              province={province}
              onProvinceChange={(value) => setParams(value ? { province: value } : {}, { replace: true })}
            />
          )}
        </div>
      </section>
    </div>
  );
}
