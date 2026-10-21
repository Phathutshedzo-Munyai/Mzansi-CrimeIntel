import { useEffect, useMemo, useState } from 'react';
import { fetchModelInfo, fetchStationList } from '@/lib/researchApi';
import type { ResearchModelInfo, ResearchStation } from '@/types/research';
import { formatNumber, formatPercent, titleCase } from '@/lib/format';
import { financialYearLabel, percentChange } from '@/lib/summary';
import { RiskBadge } from '@/components/ui/Badge';
import { Spinner } from '@/components/ui/Spinner';
import { Alert } from '@/components/ui/Alert';
import { StationCard } from '@/components/station/StationCard';
import { useStationCard } from '@/components/station/useStationCard';
import './tables.css';

type SortKey = 'station' | 'recorded' | 'forecast' | 'change';

const sortValue: Record<SortKey, (s: ResearchStation) => number | string> = {
  station: (s) => s.station,
  recorded: (s) => s.latest_crime_count,
  forecast: (s) => s.predicted_crime_count ?? -Infinity,
  change: (s) => percentChange(s.latest_crime_count, s.predicted_crime_count ?? 0) ?? -Infinity,
};

export function StationsPage() {
  const [stations, setStations] = useState<ResearchStation[] | null>(null);
  const [modelInfo, setModelInfo] = useState<ResearchModelInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [province, setProvince] = useState('');
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: 'forecast', desc: true });

  useEffect(() => {
    Promise.all([fetchStationList(), fetchModelInfo()])
      .then(([list, info]) => {
        setStations(list);
        setModelInfo(info);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Could not load station data.'));
  }, []);

  const provinces = useMemo(
    () => [...new Set((stations ?? []).map((s) => s.province).filter((p): p is string => Boolean(p)))].sort(),
    [stations],
  );

  const rows = useMemo(() => {
    if (!stations) return [];
    const term = search.trim().toLowerCase();
    const value = sortValue[sort.key];
    return stations
      .filter((s) => !term || s.station.includes(term) || (s.loc_mn ?? '').includes(term))
      .filter((s) => !province || s.province === province)
      .sort((a, b) => {
        const va = value(a);
        const vb = value(b);
        const cmp = typeof va === 'string' ? va.localeCompare(vb as string) : va - (vb as number);
        return sort.desc ? -cmp : cmp;
      });
  }, [stations, search, province, sort]);

  const order = useMemo(() => rows.map((s) => s.station), [rows]);
  const { selected, open, cardProps } = useStationCard(order);

  if (error) return <Alert kind="error">{error}</Alert>;
  if (!stations || !modelInfo) return <Spinner label="Loading stations…" />;

  const latestYear = stations[0]?.latest_year ?? 0;

  const header = (key: SortKey, label: string, numeric = true) => (
    <th className={numeric ? 'num' : ''} aria-sort={sort.key === key ? (sort.desc ? 'descending' : 'ascending') : 'none'}>
      <button
        className="sort-btn"
        onClick={() => setSort((prev) => ({ key, desc: prev.key === key ? !prev.desc : key !== 'station' }))}
      >
        {label}
        <span aria-hidden className="sort-mark">{sort.key === key ? (sort.desc ? '↓' : '↑') : ''}</span>
      </button>
    </th>
  );

  return (
    <>
      <header className="page-head">
        <h1>Stations</h1>
        <p>
          All {formatNumber(stations.length)} stations with a forecast for {financialYearLabel(latestYear + 1)}. Sort by
          any column, or open a station for its full record.
        </p>
      </header>

      <div className="table-tools">
        <input
          type="search"
          placeholder="Station or municipality"
          aria-label="Search stations"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select className="field" value={province} onChange={(e) => setProvince(e.target.value)} aria-label="Province">
          <option value="">All provinces</option>
          {provinces.map((p) => (
            <option key={p} value={p}>{p}</option>
          ))}
        </select>
        <span className="muted small">{formatNumber(rows.length)} shown</span>
      </div>

      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              {header('station', 'Station', false)}
              <th className="hide-sm">Province</th>
              {header('recorded', financialYearLabel(latestYear))}
              {header('forecast', `Forecast ${financialYearLabel(latestYear + 1)}`)}
              {header('change', 'Change')}
              <th>Risk</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((s) => {
              const change = percentChange(s.latest_crime_count, s.predicted_crime_count ?? 0);
              return (
                <tr key={s.station} className={`clickable-row ${selected === s.station ? 'active' : ''}`} onClick={() => open(s.station)}>
                  <td>
                    <button className="row-link" onClick={(e) => { e.stopPropagation(); open(s.station); }}>
                      {titleCase(s.station)}
                    </button>
                    <small className="row-sub">{titleCase(s.loc_mn)}</small>
                  </td>
                  <td className="hide-sm">{s.province ?? '—'}</td>
                  <td className="num">{formatNumber(s.latest_crime_count)}</td>
                  <td className="num strong">{formatNumber(s.predicted_crime_count)}</td>
                  <td className={`num ${change && change > 0 ? 'up' : 'down'}`}>{formatPercent(change)}</td>
                  <td><RiskBadge level={s.risk_level} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {rows.length === 0 && <p className="table-empty">No station matches that search.</p>}
      </div>

      {cardProps && <StationCard {...cardProps} stations={stations} thresholds={modelInfo.risk_thresholds} />}
    </>
  );
}
