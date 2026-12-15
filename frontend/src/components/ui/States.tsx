import type { ReactNode } from 'react';
import './ui.css';

export function Skeleton({ height = 16, width = '100%' }: { height?: number | string; width?: number | string }) {
  return <span className="skeleton" style={{ height, width }} aria-hidden="true" />;
}

/** Placeholder for a panel whose data is still loading. */
export function PanelSkeleton({ height = 240, label = 'Loading' }: { height?: number; label?: string }) {
  return (
    <div role="status" aria-label={label}>
      <Skeleton height={height} />
    </div>
  );
}

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="state">
      <h3>{title}</h3>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="state" role="alert">
      <h3>This could not be loaded</h3>
      <p>{message}</p>
      {onRetry && (
        <button className="btn btn-secondary" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}

export function Panel({
  title,
  description,
  actions,
  children,
  id,
  note,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  id?: string;
  note?: ReactNode;
}) {
  return (
    <section className="panel" id={id} aria-label={title}>
      <header className="panel-head">
        <div>
          <h2>{title}</h2>
          {description && <p>{description}</p>}
        </div>
        {actions}
      </header>
      <div className="panel-body">{children}</div>
      {note && <p className="panel-note">{note}</p>}
    </section>
  );
}

/** Marks a figure as an observation or a model output, wherever it appears. */
export function Provenance({ kind }: { kind: 'observed' | 'model' }) {
  return kind === 'observed' ? <span className="tag">Observed</span> : <span className="tag tag-model">Model output</span>;
}
