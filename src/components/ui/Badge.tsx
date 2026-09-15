import type { ReactNode } from 'react';
import './ui.css';

type Tone = 'low' | 'medium' | 'high' | 'neutral';

const RISK_TO_TONE: Record<string, Tone> = { Low: 'low', Medium: 'medium', High: 'high' };

export function Badge({ children, tone = 'neutral' }: { children: ReactNode; tone?: Tone }) {
  return <span className={`badge badge-${tone}`}>{children}</span>;
}

/** Convenience wrapper so every risk-level badge in the app uses the same
 * color mapping (see src/lib/constants.ts RISK_LEVEL_COLORS) instead of each
 * screen re-deriving it. */
export function RiskBadge({ level }: { level: 'Low' | 'Medium' | 'High' | null | undefined }) {
  if (!level) return <Badge tone="neutral">Unclassified</Badge>;
  return <Badge tone={RISK_TO_TONE[level]}>{level}</Badge>;
}
