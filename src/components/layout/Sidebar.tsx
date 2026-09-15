import { NavLink } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import './layout.css';

const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', end: true },
  // Later phases: /map, /predict, /history, station/province/municipality browsing
];

const ADMIN_NAV_ITEMS: { to: string; label: string }[] = [
  // Later phase: /admin/dataset, /admin/retrain, /admin/audit-log
];

export function Sidebar() {
  const { role } = useAuth();

  return (
    <nav className="sidebar">
      <div className="sidebar-brand">Mzansi CrimeIntel</div>
      <ul className="sidebar-nav">
        {NAV_ITEMS.map((item) => (
          <li key={item.to}>
            <NavLink to={item.to} end={item.end} className={({ isActive }) => (isActive ? 'active' : '')}>
              {item.label}
            </NavLink>
          </li>
        ))}
      </ul>
      {role === 'admin' && ADMIN_NAV_ITEMS.length > 0 && (
        <>
          <div className="sidebar-section-label">Admin</div>
          <ul className="sidebar-nav">
            {ADMIN_NAV_ITEMS.map((item) => (
              <li key={item.to}>
                <NavLink to={item.to} className={({ isActive }) => (isActive ? 'active' : '')}>
                  {item.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </>
      )}
    </nav>
  );
}
