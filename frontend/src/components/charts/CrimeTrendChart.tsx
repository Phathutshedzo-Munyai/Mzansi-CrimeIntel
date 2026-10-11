import type { ResearchStationHistoryYear } from '@/types/research';

function shortFinancialYear(fy: string): string {
  const [start, end] = fy.split('/');
  return end ? `${start}/${end.slice(2)}` : fy;
}

export function CrimeTrendChart({ history }: { history: ResearchStationHistoryYear[] }) {
  if (history.length === 0) {
    return <p style={{ color: '#5B6B85', fontSize: 14 }}>No history available for this station.</p>;
  }

  const w = 640;
  const h = 220;
  const padX = 24;
  const padTop = 12;
  const padBottom = 26;

  const values = history.map((row) => row.crime_count);
  const max = Math.max(...values) * 1.08 || 1;
  const n = history.length;
  const stepX = n > 1 ? (w - padX * 2) / (n - 1) : 0;
  const x0 = n > 1 ? padX : w / 2;

  const points = values.map((v, i) => {
    const x = x0 + i * stepX;
    const y = h - padBottom - (v / max) * (h - padBottom - padTop);
    return [x, y] as const;
  });

  const linePath = points.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const areaPath = `${linePath} L${points[n - 1][0].toFixed(1)},${h - padBottom} L${points[0][0].toFixed(1)},${h - padBottom} Z`;

  const labelEvery = Math.max(1, Math.ceil(n / 6));
  const first = history[0];
  const last = history[n - 1];

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      role="img"
      aria-label={`Crime count by financial year, from ${first.crime_count.toLocaleString('en-ZA')} in ${shortFinancialYear(first.financial_year)} to ${last.crime_count.toLocaleString('en-ZA')} in ${shortFinancialYear(last.financial_year)}`}
      style={{ width: '100%', height: 'auto', display: 'block' }}
    >
      <path d={areaPath} fill="rgba(91, 132, 177, 0.10)" stroke="none" />
      <path d={linePath} fill="none" stroke="#5B84B1" strokeWidth={2} />
      {points.map(([x, y], i) => (
        <g key={history[i].financial_year}>
          <circle cx={x} cy={y} r={2.5} fill="#5B84B1" />
          <circle cx={x} cy={y} r={10} fill="transparent">
            <title>
              {shortFinancialYear(history[i].financial_year)}: {history[i].crime_count.toLocaleString('en-ZA')}
            </title>
          </circle>
        </g>
      ))}
      {history.map((row, i) =>
        (n - 1 - i) % labelEvery === 0 ? (
          <text
            key={row.financial_year}
            x={points[i][0]}
            y={h - 8}
            fontSize={10}
            fill="#5B6B85"
            textAnchor="middle"
            fontFamily="Public Sans, sans-serif"
          >
            {shortFinancialYear(row.financial_year)}
          </text>
        ) : null,
      )}
    </svg>
  );
}