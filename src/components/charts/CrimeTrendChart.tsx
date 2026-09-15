import type { ResearchStationHistoryYear } from '@/types/research';

// "2018/2019" -> "2018/19": human-readable short financial-year labels for
// chart axes, never raw database formatting.
function shortFinancialYear(fy: string): string {
  const [start, end] = fy.split('/');
  return `${start}/${end.slice(2)}`;
}

export function CrimeTrendChart({ history }: { history: ResearchStationHistoryYear[] }) {
  const w = 640;
  const h = 220;
  const padX = 8;
  const padTop = 12;
  const padBottom = 26;

  const values = history.map((row) => row.crime_count);
  const max = Math.max(...values) * 1.08 || 1;
  const stepX = (w - padX * 2) / (values.length - 1 || 1);

  const points = values.map((v, i) => {
    const x = padX + i * stepX;
    const y = h - padBottom - (v / max) * (h - padBottom - padTop);
    return [x, y] as const;
  });

  const linePath = points.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const areaPath = `${linePath} L${points[points.length - 1][0].toFixed(1)},${h - padBottom} L${points[0][0].toFixed(1)},${h - padBottom} Z`;

  const labelEvery = Math.max(1, Math.ceil(history.length / 6));

  return (
    <svg viewBox={`0 0 ${w} ${h}`} style={{ width: '100%', height: `${h}px`, display: 'block' }}>
      <path d={areaPath} fill="rgba(91, 132, 177, 0.10)" stroke="none" />
      <path d={linePath} fill="none" stroke="#5B84B1" strokeWidth={2} />
      {points.map(([x, y], i) => (
        <circle key={history[i].financial_year} cx={x} cy={y} r={2.5} fill="#5B84B1">
          <title>
            {shortFinancialYear(history[i].financial_year)}: {history[i].crime_count.toLocaleString()}
          </title>
        </circle>
      ))}
      {history.map((row, i) =>
        i % labelEvery === 0 ? (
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
