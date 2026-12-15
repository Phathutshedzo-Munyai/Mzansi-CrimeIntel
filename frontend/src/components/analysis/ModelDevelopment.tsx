import { formatNumber } from '@/lib/format';
import { financialYearLabel } from '@/lib/summary';
import type { ResearchDriver, ResearchModelInfo } from '@/types/research';

// Where each stage lives. The served model file comes from the
// "Final Model Training" notebook (Features.ipynb); the backend reproduces
// the same steps. Keep in step with the code if it moves.
const STAGES = [
  ['Load and total', 'research_data.py', 'load_research_panel', 'Reads the SAPS file and adds a station\'s 32 category columns into one crime count per station-year.'],
  ['Pair with next year', 'research_data.py', 'load_research_panel', 'Lines each station-year up with the same station\'s total for the following year, which is what the model learns to forecast.'],
  ['Split by forecast year', 'research_data.py', 'TRAIN_YEARS, TEST_YEARS', 'Forecasts of earlier years train the model and the latest three test it, so it is never tested on years it learnt from.'],
  ['Encode municipalities', 'research_features.py', 'fit_encoders', 'Replaces each municipality name with how often it occurs in the training rows.'],
  ['Train', 'Features.ipynb / research_train.py', 'train_research_model', 'Fits the random forest on the change to next year and fixes the Low, Medium and High thresholds from training rows only.'],
  ['Test', 'research_train.py', 'evaluate_research_model', 'Scores the model\'s forecasts against what was recorded in the test years.'],
  ['Save and serve', 'main.py', 'on_startup', 'Loads backend/models/rf_original_columns.joblib (retrains the same recipe only if it is missing) and serves forecasts from it.'],
];

const FEATURES = [
  { key: 'year_n', group: 'Year', label: 'Year', meaning: 'The financial year of the input figures.', how: 'Start year of the financial year, so 2022/23 is 2022.' },
  { key: 'loc_mn_enc', group: 'Location', label: 'Local municipality', meaning: 'Which local municipality the station is in.', how: 'Share of training rows from that local municipality.' },
  { key: 'dc_mn_enc', group: 'Location', label: 'District municipality', meaning: 'Which district municipality the station is in.', how: 'Share of training rows from that district municipality.' },
  { key: 'longitude', group: 'Location', label: 'Longitude', meaning: 'Where the station is, east to west.', how: 'As recorded in the dataset; left blank when missing.' },
  { key: 'latitude', group: 'Location', label: 'Latitude', meaning: 'Where the station is, north to south.', how: 'As recorded in the dataset; left blank when missing.' },
];

// Excerpts from the backend source, shortened only where marked.
const SNAPSHOTS = [
  {
    file: 'backend/app/research_data.py',
    title: 'Pairing each year with the next and splitting',
    code: `df["crime_count"] = df[CRIME_CATEGORY_COLS].sum(axis=1)
df["year"] = df["year"].str[:4].astype(int)  # FY start year: "2008/2009" -> 2008

by_station = df.groupby("station")
df["next_count"] = by_station["crime_count"].shift(-1)
df["next_year"] = by_station["year"].shift(-1)

modelable = df.dropna(subset=["next_count"])
train = modelable[modelable["next_year"].isin(TRAIN_YEARS)]   # 2009/10 to 2019/20
test = modelable[modelable["next_year"].isin(TEST_YEARS)]     # 2020/21 to 2022/23`,
  },
  {
    file: 'backend/app/research_features.py',
    title: 'Features and target',
    code: `FEATURE_COLS = ["year_n", "loc_mn_enc", "dc_mn_enc", "longitude", "latitude", *CRIME_CATEGORY_COLS]

def change_target(df):
    return np.log1p(df["next_count"]) - np.log1p(df["crime_count"])

def to_count(change, df):
    return np.expm1(change + np.log1p(df["crime_count"]))`,
  },
  {
    file: 'backend/app/research_train.py',
    title: 'Training the random forest and setting thresholds',
    code: `encoders = fit_encoders(train_df)
regressor = RandomForestRegressor(n_estimators=100, min_samples_leaf=2, random_state=42, n_jobs=-1)
regressor.fit(encode_features(train_df, encoders), change_target(train_df))

risk_q33 = float(np.percentile(train_df["next_count"], 33))
risk_q66 = float(np.percentile(train_df["next_count"], 66))`,
  },
];

export function ModelDevelopment({ model, drivers }: { model: ResearchModelInfo; drivers: ResearchDriver[] | null }) {
  const reliance = new Map((drivers ?? []).map((d) => [d.key, d.contribution]));
  const crimeTypes = (drivers ?? []).filter((d) => d.group === 'Crime types').sort((a, b) => b.contribution - a.contribution);
  const crimeShare = crimeTypes.reduce((sum, d) => sum + d.contribution, 0);
  const [trainFrom, trainTo] = model.train_year_range;
  const [testFrom, testTo] = model.test_metrics.test_year_range;
  const pct = (v: number | undefined) => (v === undefined ? '—' : `${(v * 100).toFixed(1)}%`);

  return (
    <>
      <h3 className="dev-heading">Where it is built</h3>
      <p className="muted small">
        The model was trained in the <code>Features.ipynb</code> notebook and saved as <code>rf_original_columns.joblib</code>. The
        backend, under <code>backend/app</code>, rebuilds the same data and serves it in this order.
      </p>
      <div className="table-wrap note-gap">
        <table className="table">
          <thead>
            <tr><th>Stage</th><th>File</th><th>Function</th><th>What it does</th></tr>
          </thead>
          <tbody>
            {STAGES.map(([stage, file, fn, text], i) => (
              <tr key={stage}>
                <td><b>{i + 1}.</b> {stage}</td>
                <td><code>{file}</code></td>
                <td><code>{fn}</code></td>
                <td>{text}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h3 className="dev-heading">Features</h3>
      <p className="muted small">
        The {model.feature_cols.length} inputs the model receives for each station-year: that year's own figures from the dataset. The
        station's name is not an input; it is only used to pair each year with the station's next year.
      </p>
      <div className="table-wrap note-gap">
        <table className="table">
          <thead>
            <tr><th>Feature</th><th>Meaning</th><th>How it is calculated</th><th className="num">Reliance</th></tr>
          </thead>
          <tbody>
            {FEATURES.map((f) => (
              <tr key={f.key}>
                <td><b>{f.label}</b><br /><code className="small">{f.key}</code></td>
                <td>{f.meaning}</td>
                <td>{f.how}</td>
                <td className="num">{pct(reliance.get(f.key))}</td>
              </tr>
            ))}
            <tr>
              <td><b>32 crime categories</b><br /><code className="small">other_theft … truck_hijacking</code></td>
              <td>The station's recorded count in each SAPS category that year.</td>
              <td>
                As recorded.
                {crimeTypes.length > 0 && <> Most relied on: {crimeTypes.slice(0, 3).map((d) => d.feature.toLowerCase()).join(', ')}.</>}
              </td>
              <td className="num">{drivers ? pct(crimeShare) : '—'}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p className="muted small note-gap">
        Reliance is the trained model's feature importance. It shows how much the model leans on each input, not what causes crime.
      </p>

      <h3 className="dev-heading">Settings</h3>
      <dl className="plain-dl">
        <div><dt>Algorithm</dt><dd>Random forest regressor (scikit-learn)</dd></div>
        <div><dt>Trees, leaf size, seed</dt><dd>100 trees, at least 2 rows per leaf, random_state 42</dd></div>
        <div><dt>Target</dt><dd>Change to next year's total on the log scale, <code>{model.target}</code>, applied to this year's total to give the forecast</dd></div>
        <div><dt>Training years</dt><dd>Forecasts of {financialYearLabel(trainFrom)} to {financialYearLabel(trainTo)}, {formatNumber(model.training_rows)} station-years</dd></div>
        <div><dt>Test years</dt><dd>Forecasts of {financialYearLabel(testFrom)} to {financialYearLabel(testTo)}, {formatNumber(model.test_metrics.test_rows)} station-years</dd></div>
        <div><dt>Model version</dt><dd>{model.model_version}</dd></div>
      </dl>
      <p className="muted small note-gap">
        Training starts with forecasts of {financialYearLabel(trainFrom)}, the first year that has a year of data before it.
      </p>

      <h3 className="dev-heading">Code snapshots</h3>
      {SNAPSHOTS.map((s) => (
        <figure className="code-snap" key={s.file}>
          <figcaption><b>{s.title}</b> <code>{s.file}</code></figcaption>
          <pre><code>{s.code}</code></pre>
        </figure>
      ))}
      <p className="muted small">The snapshots leave out type hints and missing-value handling.</p>
    </>
  );
}
