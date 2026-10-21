import type { ResearchStationHistoryYear } from '@/types/research';
import { shortFinancialYear } from '@/lib/format';

const INK = '#1C1F23';
const INK_2 = '#565C64';
const RULE = '#E9E5DC';
const ACCENT = '#1F4E5F';

function niceStep(max: number, target = 4): number {
  const raw = max / target;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const norm = raw / mag;
  return (norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10) * mag;
}

const fmt = (n: number) => Math.round(n).toLocaleString();

export function CrimeTrendChart({
  history,
  forecast,
  thresholds,
}: {
  history: ResearchStationHistoryYear[];
  forecast?: { financialYear: string; value: number };
  thresholds?: { q33: number; q66: number };
}) {
  if (history.length === 0) {
    return <p className="muted small">No recorded history for this station.</p>;
  }

  const w = 640;
  const h = 240;
  const padLeft = 46;
  const padRight = 26;
  const padTop = 14;
  const padBottom = 28;

  const series = [...history.map((r) => ({ fy: r.financial_year, v: r.crime_count })), ...(forecast ? [{ fy: forecast.financialYear, v: forecast.value }] : [])];
  const n = series.length;
  const step = niceStep(Math.max(...series.map((p) => p.v)) || 1);
  const max = Math.ceil((Math.max(...series.map((p) => p.v)) * 1.05) / step) * step || step;

  const x = (i: number) => (n > 1 ? padLeft + (i * (w - padLeft - padRight)) / (n - 1) : (padLeft + w - padRight) / 2);
  const y = (v: number) => h - padBottom - (v / max) * (h - padBottom - padTop);

  const actual = history.map((r, i) => [x(i), y(r.crime_count)] as const);
  const line = actual.map(([px, py], i) => `${i === 0 ? 'M' : 'L'}${px.toFixed(1)},${py.toFixed(1)}`).join(' ');
  const last = actual[actual.length - 1];

  const ticks: number[] = [];
  for (let v = 0; v <= max; v += step) ticks.push(v);

  const labelEvery = Math.max(1, Math.ceil(n / 7));
  const bands = thresholds
    ? [
        { v: thresholds.q66, label: 'High' },
        { v: thresholds.q33, label: 'Medium' },
      ].filter((b) => b.v < max)
    : [];

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      role="img"
      aria-label={`Recorded crime from ${fmt(history[0].crime_count)} in ${shortFinancialYear(history[0].financial_year)} to ${fmt(history[history.length - 1].crime_count)} in ${shortFinancialYear(history[history.length - 1].financial_year)}${forecast ? `, forecast ${fmt(forecast.value)} for ${shortFinancialYear(forecast.financialYear)}` : ''}`}
      style={{ width: '100%', height: 'auto', display: 'block', fontFamily: 'Public Sans, sans-serif' }}
    >
      {ticks.map((t) => (
        <g key={t}>
          <line x1={padLeft} x2={w - padRight} y1={y(t)} y2={y(t)} stroke={t === 0 ? INK : RULE} strokeWidth={1} />
          <text x={padLeft - 8} y={y(t) + 3.5} fontSize={10.5} fill={INK_2} textAnchor="end">
            {fmt(t)}
          </text>
        </g>
      ))}

      {bands.map((b) => (
        <g key={b.label}>
          <line x1={padLeft} x2={w - padRight} y1={y(b.v)} y2={y(b.v)} stroke={INK_2} strokeWidth={1} strokeDasharray="2 3" />
          <text x={w - padRight} y={y(b.v) - 4} fontSize={10} fill={INK_2} textAnchor="end">
            {b.label} from {fmt(b.v)}
          </text>
        </g>
      ))}

      <path d={line} fill="none" stroke={ACCENT} strokeWidth={2} strokeLinejoin="round" />
      {actual.map(([px, py], i) => (
        <circle key={history[i].financial_year} cx={px} cy={py} r={2.5} fill={ACCENT}>
          <title>
            {shortFinancialYear(history[i].financial_year)}: {fmt(history[i].crime_count)}
          </title>
        </circle>
      ))}

      {forecast && (
        <g>
          <line x1={last[0]} y1={last[1]} x2={x(n - 1)} y2={y(forecast.value)} stroke={INK} strokeWidth={1.5} strokeDasharray="4 3" />
          <circle cx={x(n - 1)} cy={y(forecast.value)} r={4.5} fill="#fff" stroke={INK} strokeWidth={2}>
            <title>Forecast {shortFinancialYear(forecast.financialYear)}: {fmt(forecast.value)}</title>
          </circle>
        </g>
      )}

      {series.map((p, i) =>
        (n - 1 - i) % labelEvery === 0 ? (
          <text
            key={p.fy}
            x={x(i)}
            y={h - 9}
            fontSize={10.5}
            fill={forecast && i === n - 1 ? INK : INK_2}
            fontWeight={forecast && i === n - 1 ? 600 : 400}
            textAnchor="middle"
          >
            {shortFinancialYear(p.fy)}
          </text>
        ) : null,
      )}
    </svg>
  );
}
