import { formatNumber } from '@/lib/format';
import { financialYearLabel } from '@/lib/summary';
import type { ResearchDriver, ResearchModelInfo, RiskLevel } from '@/types/research';

/** The evaluation figures exactly as stored with the model. */
export function ModelEvaluationTable({ model }: { model: ResearchModelInfo }) {
  const { random_forest: rf, test_rows: rows, test_year_range: range } = model.test_metrics;
  return (
    <>
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Method</th>
              <th className="num">Mean absolute error</th>
              <th className="num">Root mean squared error</th>
              <th className="num">R²</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Random forest</td>
              <td className="num">{rf.mae.toFixed(1)}</td>
              <td className="num">{rf.rmse.toFixed(1)}</td>
              <td className="num">{rf.r2.toFixed(3)}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p className="muted small note-gap">
        Tested on {formatNumber(rows)} station-years from {financialYearLabel(range[0])} to {financialYearLabel(range[1])}, in
        crimes per station.
      </p>
    </>
  );
}

/** Where a forecast sits against the fixed thresholds. Bands are equal width by
 * design, because the High band has no upper limit; the caption says so. */
export function RiskScale({ forecast, q33, q66, level }: { forecast: number; q33: number; q66: number; level: RiskLevel }) {
  const position =
    forecast < q33
      ? (forecast / q33) / 3
      : forecast < q66
        ? 1 / 3 + ((forecast - q33) / (q66 - q33)) / 3
        : 2 / 3 + Math.min(1, (forecast - q66) / (q66 * 3)) / 3;

  return (
    <figure className="risk-scale" aria-label={`Forecast of ${formatNumber(forecast)} falls in the ${level} band`}>
      <div className="risk-scale-track">
        <span className="band-low" />
        <span className="band-medium" />
        <span className="band-high" />
        <i style={{ left: `${position * 100}%` }} aria-hidden="true" />
      </div>
      <div className="risk-scale-labels" aria-hidden="true">
        <span>Low<br />under {formatNumber(q33)}</span>
        <span>Medium<br />{formatNumber(q33)} to {formatNumber(q66)}</span>
        <span>High<br />{formatNumber(q66)} or more</span>
      </div>
      <figcaption className="muted small">The marker shows this forecast. Band widths are not to scale.</figcaption>
    </figure>
  );
}

const FEATURE_GROUPS = ['Crime types', 'Location', 'Year'] as const;

export function FeatureImportance({ drivers, top = 10 }: { drivers: ResearchDriver[]; top?: number }) {
  const shown = [...drivers].sort((a, b) => b.contribution - a.contribution).slice(0, top);
  const max = Math.max(...shown.map((d) => d.contribution), 0.0001);
  const groupShare = (g: string) => drivers.filter((d) => d.group === g).reduce((sum, d) => sum + d.contribution, 0);
  return (
    <>
      <p className="small">
        By group:{' '}
        {FEATURE_GROUPS.map((g, i) => (
          <span key={g}>{i > 0 && ', '}<b>{g.toLowerCase()}</b> {(groupShare(g) * 100).toFixed(1)}%</span>
        ))}
        .
      </p>
      <p className="muted small">Top {shown.length} of {drivers.length} inputs:</p>
      <ul className="bar-list">
        {shown.map((d) => (
          <li key={d.feature} className="bar-row bar-row-static">
            <span className="bar-label">{d.feature}</span>
            <span className="bar-track"><span style={{ width: `${(d.contribution / max) * 100}%` }} /></span>
            <span className="bar-value">{(d.contribution * 100).toFixed(1)}%</span>
          </li>
        ))}
      </ul>
      <p className="muted small note-gap">
        Feature importance is model-wide and the same for every station. It shows how much the model relies on each input,
        not what causes crime at any station.
      </p>
    </>
  );
}
