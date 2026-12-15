import { useEffect, useMemo, useState } from 'react';
import { fetchCategories, type ResearchScope } from '@/lib/researchApi';
import { useAsync } from '@/lib/useAsync';
import { formatNumber, formatPercent, shortFinancialYear } from '@/lib/format';
import { LineChart } from '@/components/charts/charts';
import { EmptyState, ErrorState, PanelSkeleton } from '@/components/ui/States';

const TOP_N = 10;

/** Recorded counts by category. Observations only: the model has no per-category output. */
export function CategoryAnalysis({ scope, year, subject }: { scope: ResearchScope; year?: string; subject: string }) {
  const { data, error, loading, reload } = useAsync(() => fetchCategories(scope), [scope.province, scope.station]);
  const [group, setGroup] = useState('');
  const [showAll, setShowAll] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);

  const yearIndex = data ? (year ? data.financial_years.indexOf(year) : data.financial_years.length - 1) : -1;

  const ranked = useMemo(() => {
    if (!data || yearIndex < 0) return [];
    const total = data.categories.reduce((sum, c) => sum + c.counts[yearIndex], 0);
    return data.categories
      .map((c) => {
        const count = c.counts[yearIndex];
        const prior = yearIndex > 0 ? c.counts[yearIndex - 1] : 0;
        return { ...c, count, share: total > 0 ? count / total : 0, change: prior > 0 ? (count - prior) / prior : null };
      })
      .sort((a, b) => b.count - a.count);
  }, [data, yearIndex]);

  useEffect(() => {
    setSelected(null);
    setGroup('');
  }, [scope.province, scope.station]);

  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (loading || !data) return <PanelSkeleton height={320} label="Loading crime categories" />;
  if (yearIndex < 0 || ranked.every((c) => c.count === 0)) {
    return <EmptyState title="No category figures for this selection" />;
  }

  const groups = [...new Set(data.categories.map((c) => c.group))].sort();
  const filtered = ranked.filter((c) => !group || c.group === group);
  const rows = showAll || group ? filtered : filtered.slice(0, TOP_N);
  const active = ranked.find((c) => c.key === selected) ?? filtered[0] ?? ranked[0];
  const max = Math.max(...filtered.map((c) => c.count), 1);
  const shortYears = data.financial_years.map(shortFinancialYear);

  return (
    <div className="category-layout">
      <div>
        <div className="toolbar">
          <select className="field toolbar-grow" aria-label="Filter by crime group" value={group} onChange={(e) => setGroup(e.target.value)}>
            <option value="">All crime groups</option>
            {groups.map((g) => (
              <option key={g} value={g}>{g}</option>
            ))}
          </select>
          {!group && (
            <button className="btn btn-secondary" onClick={() => setShowAll(!showAll)}>
              {showAll ? `Show top ${TOP_N}` : `Show all ${ranked.length}`}
            </button>
          )}
        </div>
        <ul className="bar-list">
          {rows.map((c) => (
            <li key={c.key}>
              <button className={`bar-row ${active.key === c.key ? 'active' : ''}`} aria-pressed={active.key === c.key} onClick={() => setSelected(c.key)}>
                <span className="bar-label">{c.label}{c.overlap && <sup title="Also counted in a total category">†</sup>}</span>
                <span className="bar-track"><span style={{ width: `${(c.count / max) * 100}%` }} /></span>
                <span className="bar-value">{formatNumber(c.count)}</span>
                <span className="bar-share">{(c.share * 100).toFixed(1)}%</span>
              </button>
            </li>
          ))}
        </ul>
        <p className="muted small note-gap">
          † Looks like a component of a total category (aggravated robbery or sexual offences), so it may also be counted in
          that total. Shares are of the sum of all {ranked.length} category columns, the study's total crime count.
        </p>
      </div>
      <div>
        <h3 className="sub-head">{active.label}</h3>
        <p className="muted small">
          {active.group}. {formatNumber(active.count)} recorded in {data.financial_years[yearIndex]}
          {active.change !== null && <>, {formatPercent(active.change)} on the prior year</>}.
        </p>
        <LineChart
          categories={shortYears}
          series={[{ name: 'Recorded (observed)', color: '#10203A', values: active.counts }]}
          yLabel="Recorded crimes"
          height={230}
          summary={`${subject}: ${active.label} over time, ${formatNumber(active.count)} recorded in ${data.financial_years[yearIndex]}.`}
        />
      </div>
    </div>
  );
}
