import { NavLink } from 'react-router-dom';
import './layout.css';

const NAV_ITEMS = [
  { to: '/', label: 'Overview', end: true },
  { to: '/provinces', label: 'Provinces', end: false },
  { to: '/stations', label: 'Stations', end: false },
  { to: '/compare', label: 'Compare', end: false },
];

export function Header() {
  return (
    <header className="app-header">
      <div className="app-header-brand">
        <span className="app-header-title">Mzansi CrimeIntel</span>
        <span className="app-header-subtitle">Crime analysis and forecasting for South African police stations</span>
      </div>
      <nav className="app-nav">
        {NAV_ITEMS.map((item) => (
          <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => (isActive ? 'active' : '')}>
            {item.label}
          </NavLink>
        ))}
      </nav>
    </header>
  );
}
