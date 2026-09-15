import { Outlet } from 'react-router-dom';
import { Header } from './Header';
import './layout.css';

export function AppShell() {
  return (
    <div className="app-shell">
      <Header />
      <main className="app-shell-content">
        <Outlet />
      </main>
    </div>
  );
}
