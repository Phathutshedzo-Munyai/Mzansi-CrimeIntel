import { Outlet, useLocation } from 'react-router-dom';
import { NAV_ITEMS, Sidebar } from './Sidebar';
import './layout.css';

export function AppShell() {
  const { pathname } = useLocation();
  const page = NAV_ITEMS.find((item) => (item.end ? pathname === item.to : pathname.startsWith(item.to)));

  return (
    <div className="app-shell">
      <Sidebar />
      <div className="app-main">
        {page && (
          <header className="page-header">
            <h1>{page.label}</h1>
            <p>{page.description}</p>
          </header>
        )}
        <main className="app-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
