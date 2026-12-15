import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { ResearchStation, RiskLevel } from '@/types/research';
import { formatNumber, titleCase } from '@/lib/format';
import { financialYearLabel } from '@/lib/summary';
import { RiskBadge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/States';

type SortKey = 'station' | 'loc_mn' | 'dc_mn' | 'province' | 'recorded' | 'forecast' | 'risk';

const RISK_ORDER: Record<RiskLevel, number> = { Low: 0, Medium: 1, High: 2 };

const sortValue: Record<SortKey, (s: ResearchStation) => number | string> = {
  station: (s) => s.station,
  loc_mn: (s) => s.loc_mn ?? '',
  dc_mn: (s) => s.dc_mn ?? '',
  province: (s) => s.province ?? '',
  recorded: (s) => s.latest_crime_count,
  forecast: (s) => s.predicted_crime_count ?? -Infinity,
  risk: (s) => (s.risk_level ? RISK_ORDER[s.risk_level] : -1),
};

function csvCell(value: string | number | null): string {
  const text = value === null ? '' : String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function downloadCsv(rows: ResearchStation[], recordedLabel: string, forecastLabel: string) {
  const header = ['Station', 'Municipality', 'District municipality', 'Province', `Recorded ${recordedLabel}`, `Forecast ${forecastLabel}`, 'Risk classification'];
  const lines = rows.map((s) =>
    [
      titleCase(s.station),
      titleCase(s.loc_mn),
      titleCase(s.dc_mn),
      s.province,
      s.latest_crime_count,
      s.predicted_crime_count === null ? null : Math.round(s.predicted_crime_count),
      s.risk_level,
    ]
      .map(csvCell)
      .join(','),
  );
  const url = URL.createObjectURL(new Blob([[header.map(csvCell).join(','), ...lines].join('\n')], { type: 'text/csv' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'mzansi-crimeintel-stations.csv';
  link.click();
  URL.revokeObjectURL(url);
}

export function StationTable({
  stations,
  pageSize = 15,
  provinces,
  province,
  onProvinceChange,
}: {
  stations: ResearchStation[];
  pageSize?: number;
  /** Pass these to show a province filter; leave them out when the page already scopes it. */
  provinces?: string[];
  province?: string;
  onProvinceChange?: (province: string) => void;
}) {
  const [search, setSearch] = useState('');
  const [risk, setRisk] = useState('');
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: 'forecast', desc: true });
  const [page, setPage] = useState(0);

  const rows = useMemo(() => {
    const term = search.trim().toLowerCase();
    const value = sortValue[sort.key];
    return stations
      .filter((s) => !term || s.station.includes(term) || (s.loc_mn ?? '').includes(term) || (s.dc_mn ?? '').includes(term))
      .filter((s) => !risk || s.risk_level === risk)
      .sort((a, b) => {
        const va = value(a);
        const vb = value(b);
        const cmp = typeof va === 'string' ? va.localeCompare(vb as string) : va - (vb as number);
        return sort.desc ? -cmp : cmp;
      });
  }, [stations, search, risk, sort]);

  useEffect(() => setPage(0), [search, risk, sort, stations]);

  const latestYear = stations[0]?.latest_year ?? 0;
  const recordedLabel = financialYearLabel(latestYear);
  const forecastLabel = financialYearLabel(latestYear + 1);
  const pages = Math.max(1, Math.ceil(rows.length / pageSize));
  const current = Math.min(page, pages - 1);
  const visible = rows.slice(current * pageSize, (current + 1) * pageSize);

  function header(key: SortKey, label: string, numeric = false) {
    const active = sort.key === key;
    return (
      <th className={numeric ? 'num' : undefined} aria-sort={active ? (sort.desc ? 'descending' : 'ascending') : 'none'}>
        <button
          className="th-sort"
          onClick={() => setSort({ key, desc: active ? !sort.desc : numeric })}
        >
          {label}
          <span aria-hidden="true">{active ? (sort.desc ? '↓' : '↑') : ''}</span>
        </button>
      </th>
    );
  }

  return (
    <>
      <div className="toolbar">
        <input
          type="search"
          className="field toolbar-grow"
          placeholder="Search station, municipality or district"
          aria-label="Search stations"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        {provinces && (
          <select className="field" aria-label="Filter by province" value={province ?? ''} onChange={(e) => onProvinceChange?.(e.target.value)}>
            <option value="">All provinces</option>
            {provinces.map((p) => (
              <option key={p} value={p}>{p}</option>
            ))}
          </select>
        )}
        <select className="field" aria-label="Filter by risk classification" value={risk} onChange={(e) => setRisk(e.target.value)}>
          <option value="">All risk classes</option>
          <option value="High">High risk</option>
          <option value="Medium">Medium risk</option>
          <option value="Low">Low risk</option>
        </select>
        <button className="btn btn-secondary" disabled={rows.length === 0} onClick={() => downloadCsv(rows, recordedLabel, forecastLabel)}>
          Export CSV
        </button>
      </div>

      {rows.length === 0 ? (
        <EmptyState title="No stations match these filters">Try a different name, or clear the risk filter.</EmptyState>
      ) : (
        <>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  {header('station', 'Police station')}
                  {header('loc_mn', 'Municipality')}
                  {header('dc_mn', 'District municipality')}
                  {header('province', 'Province')}
                  {header('recorded', `Recorded ${recordedLabel}`, true)}
                  {header('forecast', `Forecast ${forecastLabel}`, true)}
                  {header('risk', 'Risk class')}
                </tr>
              </thead>
              <tbody>
                {visible.map((s) => (
                  <tr key={s.station}>
                    <td><Link to={`/stations/${encodeURIComponent(s.station)}`}>{titleCase(s.station)}</Link></td>
                    <td>{titleCase(s.loc_mn)}</td>
                    <td>{titleCase(s.dc_mn)}</td>
                    <td>{s.province ?? 'Not recorded'}</td>
                    <td className="num">{formatNumber(s.latest_crime_count)}</td>
                    <td className="num">{formatNumber(s.predicted_crime_count)}</td>
                    <td><RiskBadge level={s.risk_level} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="pager">
            <span className="muted small" role="status">
              {formatNumber(current * pageSize + 1)}–{formatNumber(Math.min((current + 1) * pageSize, rows.length))} of {formatNumber(rows.length)} stations
            </span>
            <div className="pager-buttons">
              <button className="btn btn-secondary" disabled={current === 0} onClick={() => setPage(current - 1)}>Previous</button>
              <button className="btn btn-secondary" disabled={current >= pages - 1} onClick={() => setPage(current + 1)}>Next</button>
            </div>
          </div>
        </>
      )}
    </>
  );
}
