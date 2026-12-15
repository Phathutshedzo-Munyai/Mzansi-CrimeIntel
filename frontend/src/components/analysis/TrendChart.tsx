import { ChangeChart, LineChart, type LineSeries } from '@/components/charts/charts';
import { formatNumber, shortFinancialYear } from '@/lib/format';
import type { ResearchTrends } from '@/types/research';

const RECORDED = '#10203A';
const MODEL = '#2E5C8A';
const FORECAST = '#B7791F';

/** Observations, held-out test predictions and the forecast, kept visibly apart. */
export function TrendChart({ trends, height, subject }: { trends: ResearchTrends; height?: number; subject: string }) {
  const years = trends.years;
  const categories = [...years.map((y) => shortFinancialYear(y.financial_year)), shortFinancialYear(trends.forecast.financial_year)];
  const last = years.length - 1;

  const series: LineSeries[] = [
    { name: 'Recorded (observed)', color: RECORDED, values: [...years.map((y) => y.recorded), null] },
    { name: 'Test-year prediction (model)', color: MODEL, dashed: true, marker: 'ring', values: [...years.map((y) => y.test_predicted), null] },
    {
      name: 'Forecast (model)',
      color: FORECAST,
      dashed: true,
      marker: 'ring',
      values: [...years.map(() => null), trends.forecast.value],
      bridgeFrom: { index: last, value: years[last].recorded },
    },
  ];

  return (
    <LineChart
      categories={categories}
      series={series}
      yLabel="Recorded crimes"
      height={height}
      shadeFrom={categories.length - 1}
      shadeLabel="Forecast"
      summary={`${subject}: recorded crime was ${formatNumber(years[last].recorded)} in ${years[last].financial_year}. The model forecasts ${formatNumber(trends.forecast.value)} for ${trends.forecast.financial_year}.`}
    />
  );
}

export function YearChangeChart({ trends, subject }: { trends: ResearchTrends; subject: string }) {
  const steps = trends.years.slice(1).map((y, i) => {
    const prior = trends.years[i].recorded;
    return { label: shortFinancialYear(y.financial_year), change: prior > 0 ? (y.recorded - prior) / prior : 0 };
  });
  const latest = steps[steps.length - 1];
  return (
    <ChangeChart
      categories={steps.map((s) => s.label)}
      values={steps.map((s) => s.change)}
      summary={`${subject}: recorded crime changed ${(latest.change * 100).toFixed(1)}% in ${latest.label}.`}
    />
  );
}
