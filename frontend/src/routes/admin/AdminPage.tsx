import { useResearchData } from '@/context/ResearchData';
import { useAuth } from '@/context/AuthContext';
import { fetchDataset } from '@/lib/researchApi';
import { supabase } from '@/lib/supabase';
import { useAsync } from '@/lib/useAsync';
import { formatNumber } from '@/lib/format';
import { financialYearLabel } from '@/lib/summary';
import { EmptyState, ErrorState, Panel, PanelSkeleton } from '@/components/ui/States';

interface AuditRow {
  id: string;
  action: string;
  target: string | null;
  created_at: string;
}

function when(iso: string) {
  return new Date(iso).toLocaleString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

async function fetchAuditLog(): Promise<AuditRow[]> {
  const { data, error } = await supabase
    .from('audit_log')
    .select('id, action, target, created_at')
    .order('created_at', { ascending: false })
    .limit(20);
  if (error) throw new Error(error.message);
  return data ?? [];
}

export function AdminPage() {
  const { user } = useAuth();
  const { model, error, reload } = useResearchData();
  const dataset = useAsync(fetchDataset, []);
  const audit = useAsync(fetchAuditLog, []);

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>Administration</h1>
          <p>Model and dataset status. Signed in as {user?.email}.</p>
        </div>
      </header>

      <div className="grid-1-1">
        <Panel title="System status">
          <dl className="plain-dl">
            <div><dt>Analysis service</dt><dd>{error ? 'Unreachable' : model ? 'Responding' : 'Checking…'}</dd></div>
            <div><dt>Research model</dt><dd>{model ? 'Loaded' : error ? 'Unknown' : 'Checking…'}</dd></div>
          </dl>
          {error && <ErrorState message={error} onRetry={reload} />}
        </Panel>

        <Panel title="Model status and training">
          {model ? (
            <dl className="plain-dl">
              <div><dt>Model version</dt><dd>{model.model_version}</dd></div>
              <div><dt>Last trained</dt><dd>{when(model.loaded_at)}</dd></div>
              <div><dt>Training rows</dt><dd>{formatNumber(model.training_rows)}</dd></div>
              <div><dt>Training years</dt><dd>{financialYearLabel(model.train_year_range[0])} to {financialYearLabel(model.train_year_range[1])}</dd></div>
              <div><dt>Features</dt><dd>{model.feature_cols.length}</dd></div>
            </dl>
          ) : <PanelSkeleton height={130} label="Loading model status" />}
        </Panel>

        <Panel title="Dataset">
          {dataset.error ? <ErrorState message={dataset.error} onRetry={dataset.reload} /> : dataset.data ? (
            <dl className="plain-dl">
              <div><dt>Rows</dt><dd>{formatNumber(dataset.data.rows)}</dd></div>
              <div><dt>Stations</dt><dd>{formatNumber(dataset.data.stations)}</dd></div>
              <div><dt>Coverage</dt><dd>{dataset.data.first_financial_year} to {dataset.data.last_financial_year}</dd></div>
              <div><dt>Train and test rows</dt><dd>{formatNumber(dataset.data.training_rows)} and {formatNumber(dataset.data.test_rows)}</dd></div>
              <div><dt>Missing coordinates</dt><dd>{formatNumber(dataset.data.stations_missing_coordinates)} stations</dd></div>
              <div><dt>Missing province</dt><dd>{formatNumber(dataset.data.stations_missing_province)} stations</dd></div>
            </dl>
          ) : <PanelSkeleton height={130} label="Loading dataset" />}
        </Panel>

        <Panel title="Retraining and dataset uploads">
          <EmptyState title="Not available in this interface">
            Forecasts come from the research model, which is read from a CSV dataset and retrained on the server with{' '}
            <code>scripts/train_research_model.py</code>. No protected endpoint exposes that here, and the older upload and retrain
            functions feed a separate database path that does not change these forecasts.
          </EmptyState>
        </Panel>
      </div>

      <Panel title="Administrative activity">
        {audit.error ? (
          <ErrorState message={audit.error} onRetry={audit.reload} />
        ) : !audit.data ? (
          <PanelSkeleton height={120} label="Loading activity" />
        ) : audit.data.length === 0 ? (
          <EmptyState title="No activity recorded" />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>When</th><th>Action</th><th>Target</th></tr></thead>
              <tbody>
                {audit.data.map((row) => (
                  <tr key={row.id}><td>{when(row.created_at)}</td><td>{row.action}</td><td>{row.target ?? '—'}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}
