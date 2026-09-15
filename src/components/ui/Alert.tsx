import type { ReactNode } from 'react';
import './ui.css';

type AlertKind = 'info' | 'warning' | 'error' | 'success';

export function Alert({ kind = 'info', children }: { kind?: AlertKind; children: ReactNode }) {
  return (
    <div className={`alert alert-${kind}`} role={kind === 'error' ? 'alert' : 'status'}>
      {children}
    </div>
  );
}
