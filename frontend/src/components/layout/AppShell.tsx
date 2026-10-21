import { NavLink, Outlet } from 'react-router-dom';
import './layout.css';

const NAV_ITEMS = [
  { to: '/', label: 'Map', end: true },
  { to: '/provinces', label: 'Provinces', end: false },
  { to: '/stations', label: 'Stations', end: false },
];

export function AppShell() {
  return (
    <div className="app-shell">
      <header className="masthead">
        <div className="masthead-inner">
          <NavLink to="/" className="wordmark">
            Mzansi <span>CrimeIntel</span>
          </NavLink>
          <nav className="masthead-nav" aria-label="Main">
            {NAV_ITEMS.map((item) => (
              <NavLink key={item.to} to={item.to} end={item.end}>
                {item.label}
              </NavLink>
            ))}
          </nav>
        </div>
      </header>
      <main className="app-content">
        <Outlet />
      </main>
      <footer className="colophon">
        <p>
          Figures are total recorded crime per police station, from SAPS annual statistics. Forecasts come from a
          random forest trained on 2011/12–2019/20. They are estimates and should be read alongside local knowledge.
        </p>
      </footer>
    </div>
  );
}
