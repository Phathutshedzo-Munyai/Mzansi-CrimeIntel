import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useEffect } from 'react';
import { useAuth } from '@/context/AuthContext';
import { Logo } from './Logo';
import './layout.css';

const NAV_ITEMS = [
  { to: '/dashboard', label: 'Intelligence overview' },
  { to: '/provinces', label: 'Provinces' },
  { to: '/stations', label: 'Stations' },
  { to: '/forecasting', label: 'Forecasting' },
  { to: '/about-data', label: 'About the data' },
];

export function AppShell() {
  const { configured, session, role, signOut } = useAuth();
  const { pathname } = useLocation();

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  return (
    <div className="shell">
      <a className="skip-link" href="#main">Skip to content</a>
      <aside className="sidebar">
        <Link to="/" className="brand" aria-label="Mzansi CrimeIntel home">
          <Logo />
          <span>Mzansi CrimeIntel</span>
        </Link>
        <nav className="side-nav" aria-label="Main">
          {NAV_ITEMS.map((item) => (
            <NavLink key={item.to} to={item.to}>
              {item.label}
            </NavLink>
          ))}
          {/* The link is a convenience; AdminRoute and the server enforce access. */}
          {role === 'admin' && <NavLink to="/admin">Administration</NavLink>}
        </nav>
        <div className="side-foot">
          {session ? (
            <button className="side-action" onClick={() => void signOut()}>Sign out</button>
          ) : (
            configured && <NavLink className="side-action" to="/login">Sign in</NavLink>
          )}
        </div>
      </aside>
      <main className="workspace" id="main">
        <Outlet />
        <footer className="work-foot">
          Source: SAPS annual station-level crime statistics. Map data &copy; OpenStreetMap contributors. See{' '}
          <Link to="/about-data">about the data</Link>.
        </footer>
      </main>
    </div>
  );
}
