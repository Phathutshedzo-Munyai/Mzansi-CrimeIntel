import type { ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import './layout.css';

const icon = (path: ReactNode) => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {path}
  </svg>
);

export const NAV_ITEMS = [
  {
    to: '/',
    label: 'Overview',
    end: true,
    description: 'National risk map and station forecasts',
    icon: icon(<><rect x="3" y="3" width="7" height="9" rx="1.5" /><rect x="14" y="3" width="7" height="5" rx="1.5" /><rect x="14" y="12" width="7" height="9" rx="1.5" /><rect x="3" y="16" width="7" height="5" rx="1.5" /></>),
  },
  {
    to: '/provinces',
    label: 'Provinces',
    end: false,
    description: 'Station counts and risk levels by province',
    icon: icon(<><path d="M9 4 3 6.5v13.5l6-2.5 6 2.5 6-2.5V4l-6 2.5L9 4Z" /><path d="M9 4v13.5M15 6.5V20" /></>),
  },
  {
    to: '/stations',
    label: 'Stations',
    end: false,
    description: 'Every police station with its forecast risk level',
    icon: icon(<><path d="M12 3 4 6v5c0 5 3.4 8.6 8 10 4.6-1.4 8-5 8-10V6l-8-3Z" /><path d="m9 12 2 2 4-4" /></>),
  },
];

export function Sidebar() {
  return (
    <aside className="sidebar">
      <div className="sidebar-brand">
        <span className="sidebar-logo" aria-hidden>MC</span>
        <span className="sidebar-brand-text">
          <span className="sidebar-title">Mzansi CrimeIntel</span>
          <span className="sidebar-tagline">Crime forecasting</span>
        </span>
      </div>
      <nav className="sidebar-nav" aria-label="Main">
        {NAV_ITEMS.map((item) => (
          <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => (isActive ? 'active' : '')}>
            {item.icon}
            <span>{item.label}</span>
          </NavLink>
        ))}
      </nav>
      <div className="sidebar-footer">Decision support for South African police stations. Forecasts are estimates.</div>
    </aside>
  );
}
