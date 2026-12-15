import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { formatNumber } from '@/lib/format';
import '@/components/ui/ui.css';

function useWidth<T extends HTMLElement>(fallback = 640) {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(fallback);
  useLayoutEffect(() => {
    if (ref.current) setWidth(ref.current.clientWidth || fallback);
  }, [fallback]);
  useEffect(() => {
    if (!ref.current || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width || fallback));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [fallback]);
  return [ref, width] as const;
}

function niceStep(max: number, target = 4): number {
  if (max <= 0) return 1;
  const raw = max / target;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const norm = raw / mag;
  return (norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10) * mag;
}

function compact(n: number): string {
  if (Math.abs(n) >= 1_000_000) return `${(n / 1_000_000).toLocaleString(undefined, { maximumFractionDigits: 1 })}m`;
  if (Math.abs(n) >= 10_000) return `${Math.round(n / 1000)}k`;
  return n.toLocaleString();
}

export interface LineSeries {
  name: string;
  color: string;
  values: (number | null)[];
  dashed?: boolean;
  /** Draws a connector from this earlier point, without inventing a value there. */
  bridgeFrom?: { index: number; value: number };
  marker?: 'dot' | 'ring';
}

/** Time series on a zero-based axis, so a small change never looks like a large one. */
export function LineChart({
  categories,
  series,
  yLabel,
  height = 260,
  shadeFrom,
  shadeLabel,
  summary,
  formatValue = (n: number) => formatNumber(n),
}: {
  categories: string[];
  series: LineSeries[];
  yLabel: string;
  height?: number;
  shadeFrom?: number;
  shadeLabel?: string;
  /** Plain-language reading of the chart, for screen readers. */
  summary: string;
  formatValue?: (n: number) => string;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);

  const margin = { top: 22, right: 14, bottom: 26, left: 50 };
  const plotW = Math.max(40, width - margin.left - margin.right);
  const plotH = height - margin.top - margin.bottom;

  const all = series.flatMap((s) => s.values.filter((v): v is number => v !== null));
  const max = Math.max(...all, 1);
  const step = niceStep(max);
  const top = Math.ceil(max / step) * step;
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);

  const band = plotW / Math.max(1, categories.length);
  const x = (i: number) => margin.left + band * (i + 0.5);
  const y = (v: number) => margin.top + plotH - (v / top) * plotH;
  const labelEvery = Math.ceil(categories.length / Math.max(2, Math.floor(plotW / 56)));

  function paths(s: LineSeries): string[] {
    const out: string[] = [];
    let current = s.bridgeFrom ? `M${x(s.bridgeFrom.index)} ${y(s.bridgeFrom.value)}` : '';
    s.values.forEach((v, i) => {
      if (v === null) {
        if (current.includes('L')) out.push(current);
        current = s.bridgeFrom && i <= s.bridgeFrom.index ? current : '';
        return;
      }
      current += current ? `L${x(i)} ${y(v)}` : `M${x(i)} ${y(v)}`;
    });
    if (current.includes('L')) out.push(current);
    return out;
  }

  function onMove(e: MouseEvent<SVGRectElement>) {
    const box = e.currentTarget.getBoundingClientRect();
    const i = Math.floor(((e.clientX - box.left) / box.width) * categories.length);
    setHover(Math.max(0, Math.min(categories.length - 1, i)));
  }

  function onKey(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const delta = e.key === 'ArrowLeft' ? -1 : 1;
    setHover((h) => Math.max(0, Math.min(categories.length - 1, (h ?? categories.length - 1) + delta)));
  }

  const tooltipLeft = hover !== null ? Math.min(Math.max(0, x(hover) + 10), Math.max(0, width - 190)) : 0;
  const tooltipRows = hover === null ? [] : series.filter((s) => s.values[hover] !== null);

  return (
    <div ref={ref} className="chart" tabIndex={0} onKeyDown={onKey} onBlur={() => setHover(null)} aria-label={summary} role="img">
      <svg height={height} aria-hidden="true">
        {shadeFrom !== undefined && (
          <>
            <rect x={margin.left + band * shadeFrom} y={margin.top} width={band * (categories.length - shadeFrom)} height={plotH} fill="#EEF2F7" />
            {shadeLabel && (
              <text x={margin.left + band * shadeFrom + band * (categories.length - shadeFrom) / 2} y={margin.top - 7} fontSize="11" fill="#566170" textAnchor="middle">
                {shadeLabel}
              </text>
            )}
          </>
        )}
        <text x={0} y={11} fontSize="11" fill="#566170">{yLabel}</text>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={margin.left} x2={width - margin.right} y1={y(t)} y2={y(t)} stroke={t === 0 ? '#AEB6C2' : '#ECEEF2'} />
            <text x={margin.left - 7} y={y(t) + 4} fontSize="11" fill="#566170" textAnchor="end">{compact(t)}</text>
          </g>
        ))}
        {categories.map((c, i) =>
          (categories.length - 1 - i) % labelEvery === 0 ? (
            <text key={c} x={x(i)} y={height - 8} fontSize="11" fill="#566170" textAnchor="middle">{c}</text>
          ) : null,
        )}
        {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={margin.top} y2={margin.top + plotH} stroke="#AEB6C2" />}
        {series.map((s) => (
          <g key={s.name}>
            {paths(s).map((d) => (
              <path key={d} d={d} fill="none" stroke={s.color} strokeWidth="1.75" strokeDasharray={s.dashed ? '5 4' : undefined} />
            ))}
            {s.values.map((v, i) =>
              v === null ? null : (
                <circle
                  key={i}
                  cx={x(i)}
                  cy={y(v)}
                  r={s.marker === 'ring' ? 3.5 : hover === i ? 3.5 : 2}
                  fill={s.marker === 'ring' ? '#fff' : s.color}
                  stroke={s.color}
                  strokeWidth={s.marker === 'ring' ? 1.75 : 0}
                />
              ),
            )}
          </g>
        ))}
        <rect x={margin.left} y={margin.top} width={plotW} height={plotH} fill="transparent" onMouseMove={onMove} onMouseLeave={() => setHover(null)} />
      </svg>
      {hover !== null && tooltipRows.length > 0 && (
        <div className="chart-tooltip" style={{ left: tooltipLeft }}>
          <strong>{categories[hover]}</strong>
          {tooltipRows.map((s) => (
            <div key={s.name}>
              <span>{s.name}</span>
              <b>{formatValue(s.values[hover] as number)}</b>
            </div>
          ))}
        </div>
      )}
      <div className="chart-legend" aria-hidden="true">
        {series.map((s) => (
          <span key={s.name}>
            <svg width="20" height="8" style={{ width: 20 }}>
              <line x1="0" x2="20" y1="4" y2="4" stroke={s.color} strokeWidth="2" strokeDasharray={s.dashed ? '4 3' : undefined} />
            </svg>
            {s.name}
          </span>
        ))}
      </div>
    </div>
  );
}

/** Signed bars around a zero line, for year-on-year change. */
export function ChangeChart({
  categories,
  values,
  summary,
  height = 220,
}: {
  categories: string[];
  values: number[];
  summary: string;
  height?: number;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const margin = { top: 12, right: 8, bottom: 26, left: 44 };
  const plotW = Math.max(40, width - margin.left - margin.right);
  const plotH = height - margin.top - margin.bottom;
  const extent = Math.max(0.01, ...values.map((v) => Math.abs(v)));
  const step = niceStep(extent, 2);
  const top = Math.ceil(extent / step) * step;
  const y = (v: number) => margin.top + plotH / 2 - (v / top) * (plotH / 2);
  const band = plotW / Math.max(1, values.length);
  const labelEvery = Math.ceil(values.length / Math.max(2, Math.floor(plotW / 56)));

  return (
    <div ref={ref} className="chart" role="img" aria-label={summary}>
      <svg height={height} aria-hidden="true" onMouseLeave={() => setHover(null)}>
        {[-top, 0, top].map((t) => (
          <g key={t}>
            <line x1={margin.left} x2={width - margin.right} y1={y(t)} y2={y(t)} stroke={t === 0 ? '#AEB6C2' : '#ECEEF2'} />
            <text x={margin.left - 7} y={y(t) + 4} fontSize="11" fill="#566170" textAnchor="end">
              {t > 0 ? '+' : t < 0 ? '−' : ''}{Math.abs(t * 100).toLocaleString(undefined, { maximumFractionDigits: 1 })}%
            </text>
          </g>
        ))}
        {values.map((v, i) => {
          const bx = margin.left + band * i;
          return (
            <g key={categories[i]} onMouseEnter={() => setHover(i)}>
              <rect x={bx} y={margin.top} width={band} height={plotH} fill={hover === i ? '#F3F4F6' : 'transparent'} />
              <rect x={bx + band * 0.2} y={Math.min(y(v), y(0))} width={band * 0.6} height={Math.max(1, Math.abs(y(v) - y(0)))} fill={v > 0 ? '#A63A3F' : '#3B7A5C'} />
              {(values.length - 1 - i) % labelEvery === 0 && (
                <text x={bx + band / 2} y={height - 8} fontSize="11" fill="#566170" textAnchor="middle">{categories[i]}</text>
              )}
            </g>
          );
        })}
      </svg>
      {hover !== null && (
        <div className="chart-tooltip" style={{ left: Math.min(margin.left + band * hover + band, Math.max(0, width - 160)) }}>
          <strong>{categories[hover]}</strong>
          <div>
            <span>Change on prior year</span>
            <b>{values[hover] > 0 ? '+' : values[hover] < 0 ? '−' : ''}{Math.abs(values[hover] * 100).toFixed(1)}%</b>
          </div>
        </div>
      )}
    </div>
  );
}

export function Sparkline({ values, color = '#2E5C8A', label }: { values: number[]; color?: string; label: string }) {
  if (values.length < 2) return null;
  const w = 96;
  const h = 26;
  const max = Math.max(...values);
  const min = Math.min(...values);
  const span = max - min || 1;
  const points = values.map((v, i) => `${(i / (values.length - 1)) * w},${h - 3 - ((v - min) / span) * (h - 6)}`);
  const [lastX, lastY] = points[points.length - 1].split(',');
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label} style={{ overflow: 'visible', flexShrink: 0 }}>
      <polyline points={points.join(' ')} fill="none" stroke={color} strokeWidth="1.5" />
      <circle cx={lastX} cy={lastY} r="2" fill={color} />
    </svg>
  );
}
