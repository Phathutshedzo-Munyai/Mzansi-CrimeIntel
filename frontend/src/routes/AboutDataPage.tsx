import { fetchCategories, fetchDataset } from '@/lib/researchApi';
import { useAsync } from '@/lib/useAsync';
import { formatNumber, shortFinancialYear } from '@/lib/format';
import { ErrorState, Panel, PanelSkeleton } from '@/components/ui/States';

const SOURCES = [
  ['Crime statistics', 'SAPS annual crime statistics, with one row per police station per financial year.'],
  ['Province reference', 'Links each local and district municipality to its province, because some municipality names repeat.'],
];

export function AboutDataPage() {
  const dataset = useAsync(fetchDataset, []);
  const categories = useAsync(fetchCategories, []);
  const d = dataset.data;
  const years = categories.data?.financial_years ?? [];
  const latestIndex = years.length - 1;
  const latestYear = years[latestIndex];
  const rows = [...(categories.data?.categories ?? [])].sort(
    (a, b) => a.group.localeCompare(b.group) || a.label.localeCompare(b.label),
  );

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>About the data</h1>
          <p>What the platform's figures are built from, what the dataset covers, and what to keep in mind when reading them.</p>
        </div>
      </header>

      <div className="grid-1-1">
        <Panel title="Sources" description="The three files behind the platform.">
          <ul className="fact-list">
            {SOURCES.map(([name, text]) => (
              <li key={name}><strong>{name}.</strong> {text}</li>
            ))}
          </ul>
        </Panel>
        <Panel title="Coverage" description="Counted from the dataset the platform is running on.">
          {dataset.error ? <ErrorState message={dataset.error} onRetry={dataset.reload} /> : d ? (
            <dl className="plain-dl">
              <div><dt>Financial years</dt><dd>{d.financial_years}, from {d.first_financial_year} to {d.last_financial_year}</dd></div>
              <div><dt>Police stations</dt><dd>{formatNumber(d.stations)}</dd></div>
              <div><dt>Station-year rows</dt><dd>{formatNumber(d.rows)}</dd></div>
              <div><dt>Crime categories</dt><dd>{d.category_columns}</dd></div>
              <div><dt>Stations without coordinates</dt><dd>{d.stations_missing_coordinates}</dd></div>
              <div><dt>Stations without a province match</dt><dd>{d.stations_missing_province}</dd></div>
            </dl>
          ) : <PanelSkeleton height={190} label="Loading coverage" />}
        </Panel>
      </div>

      <Panel title="Reading the data" description="Limits that apply to every figure drawn from this dataset.">
        <ul className="fact-list">
          <li><strong>Recorded, not actual, crime.</strong> The data contains crime that was reported or detected, so under-reporting and changes in policing affect it.</li>
          <li><strong>Totals may double count.</strong> A station's total is the sum of all its category columns, and some columns appear to be parts of other columns. These are marked below.</li>
          <li><strong>Gaps in matching.</strong> Stations without coordinates are left off the map, and stations without a province match are left out of provincial views.</li>
          <li><strong>2020/21 is unusual.</strong> Recorded crime fell sharply that year, during the COVID-19 pandemic.</li>
        </ul>
      </Panel>

      <Panel
        title="Crime categories"
        description={latestYear ? `All categories in the dataset, with national recorded counts for ${shortFinancialYear(latestYear)}.` : 'All categories in the dataset.'}
      >
        {categories.error ? <ErrorState message={categories.error} onRetry={categories.reload} /> : categories.data ? (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Category</th>
                  <th>Group</th>
                  <th className="num">Recorded</th>
                  <th>Note</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((c) => (
                  <tr key={c.key}>
                    <td>{c.label}</td>
                    <td>{c.group}</td>
                    <td className="num">{formatNumber(c.counts[latestIndex])}</td>
                    <td className="muted small">{c.overlap ? 'Appears to be part of another column' : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <PanelSkeleton height={400} label="Loading categories" />}
      </Panel>
    </div>
  );
}
