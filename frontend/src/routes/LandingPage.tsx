import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { useResearchData } from '@/context/ResearchData';
import { Logo } from '@/components/layout/Logo';
import { SA_RINGS } from '@/components/map/saBoundary';
import { formatNumber } from '@/lib/format';
import { financialYearLabel, totals } from '@/lib/summary';

// Same simple projection for the outline and the stations: x and y are degrees
// scaled so the country keeps its shape at this latitude.
const W = 1000;
const H = 915;
const projectX = (lng: number) => ((lng - 16) / 17.5) * W;
const projectY = (lat: number) => ((-21.5 - lat) / 14) * H;
const OUTLINE = SA_RINGS.map((ring) => `M${ring.map(([lat, lng]) => `${projectX(lng).toFixed(1)} ${projectY(lat).toFixed(1)}`).join('L')}Z`).join('');

const DOT = { Low: '#7FA8C9', Medium: '#E2B869', High: '#E08A83' };

function StationField() {
  const { stations } = useResearchData();
  const dots = useMemo(
    () =>
      (stations ?? [])
        .filter((s) => s.latitude !== null && s.longitude !== null && s.longitude >= 16 && s.longitude <= 33.5 && s.latitude >= -35.5 && s.latitude <= -21.5)
        .map((s) => ({
          key: s.station,
          x: projectX(s.longitude as number),
          y: projectY(s.latitude as number),
          fill: s.risk_level ? DOT[s.risk_level] : '#8A93A0',
        })),
    [stations],
  );

  return (
    <figure className="hero-map">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Map of South Africa with a point for each police station, coloured by forecast risk class">
        <path d={OUTLINE} fill="#172A48" stroke="#42597D" strokeWidth="2" fillRule="evenodd" strokeLinejoin="round" />
        {dots.map((d) => (
          <circle key={d.key} cx={d.x} cy={d.y} r="3.4" fill={d.fill} opacity="0.9" />
        ))}
      </svg>
      <figcaption>
        {dots.length > 0 ? `${formatNumber(dots.length)} SAPS stations, by forecast risk class:` : 'South Africa.'}
        {dots.length > 0 && (
          <>
            <span><i style={{ background: DOT.High }} />High</span>
            <span><i style={{ background: DOT.Medium }} />Medium</span>
            <span><i style={{ background: DOT.Low }} />Low</span>
          </>
        )}
      </figcaption>
    </figure>
  );
}

const CAPABILITIES = [
  ['Historical crime analysis', 'Fifteen financial years of station-level statistics, explored by province, municipality, station and crime category.'],
  ['Machine-learning forecasting', 'A random forest forecasts each station\'s next-year recorded crime count, and is tested on years it never trained on.'],
  ['Station-level risk assessment', 'Each forecast is compared with fixed historical thresholds to give a Low, Medium or High class, with the reasoning shown.'],
  ['Crime pattern visualisation', 'A map, trends and rankings show where recorded crime is concentrated and how it has changed over time.'],
];

export function LandingPage() {
  const { configured, session } = useAuth();
  const { stations, model } = useResearchData();
  const national = stations ? totals(stations) : null;
  const latestYear = stations?.[0]?.latest_year;

  return (
    <div className="landing">
      <div className="landing-top">
        <header className="landing-nav">
          <Link to="/" className="brand"><Logo /><span>Mzansi CrimeIntel</span></Link>
          <nav aria-label="Main">
            <Link to="/dashboard">Overview</Link>
            <a href="#about">About the project</a>
            <Link to="/about-data">About the data</Link>
            {configured && !session && <Link to="/login">Sign in</Link>}
          </nav>
        </header>

        <section className="hero">
          <div>
            <h1>Turning Crime Data Into Actionable Intelligence.</h1>
            <p>
              An analytical platform using historical crime statistics and machine learning to understand crime patterns,
              forecast future crime counts and support evidence-informed public-safety decisions across South Africa.
            </p>
            <div className="hero-actions">
              <Link className="btn btn-light" to="/dashboard">Explore Crime Intelligence</Link>
              <a className="btn btn-outline" href="#about">Learn About the Research</a>
            </div>
          </div>
          <StationField />
        </section>
      </div>

      {national && model && latestYear && (
        <section className="fact-strip" aria-label="The study at a glance">
          <div><strong>{formatNumber(national.stations)}</strong><span>police stations</span></div>
          <div><strong>{formatNumber(national.recorded)}</strong><span>crimes recorded in {financialYearLabel(latestYear)}</span></div>
          <div><strong>{formatNumber(national.forecast)}</strong><span>forecast for {financialYearLabel(latestYear + 1)}, a model estimate</span></div>
          <div><strong>{formatNumber(model.test_metrics.test_rows)}</strong><span>held-out station-years used for testing</span></div>
        </section>
      )}

      <section className="landing-section" id="about">
        <div className="section-intro">
          <h2>About the project</h2>
          <p>
            Mzansi CrimeIntel is an honours research project, Crime Analysis for Public Safety Improvement Using Machine Learning.
            It brings together understanding what has been recorded, estimating what may come next, and showing where more
            attention could be useful.
          </p>
        </div>
        <ul className="capability-list">
          {CAPABILITIES.map(([title, text]) => (
            <li key={title}><h3>{title}</h3><p>{text}</p></li>
          ))}
        </ul>
      </section>

      <footer className="landing-foot">
        <div>
          <p className="landing-foot-title">Mzansi CrimeIntel</p>
          <p>Honours research project in Computer Science: Crime Analysis for Public Safety Improvement Using Machine Learning.</p>
        </div>
        <div>
          <p className="landing-foot-title">Data</p>
          <p>Source data: South African Police Service annual station-level crime statistics. Map data &copy; OpenStreetMap contributors. <Link to="/about-data">About the data</Link>.</p>
        </div>
        <div>
          <p className="landing-foot-title">Disclaimer</p>
          <p>An academic project, not an official SAPS system. Forecasts are estimates from historical patterns, not confirmed future events, and risk classes describe expected recorded volume, not the danger of any person or community.</p>
        </div>
      </footer>
    </div>
  );
}
