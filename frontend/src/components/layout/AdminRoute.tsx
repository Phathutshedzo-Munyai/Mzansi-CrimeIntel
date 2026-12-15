import { Link, Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { Spinner } from '@/components/ui/Spinner';
import { Alert } from '@/components/ui/Alert';

/** Client-side gate only, for navigation UX -- the real enforcement is
 * server-side in the admin-retrain/admin-dataset edge functions'
 * requireAdmin() check (see supabase/functions/_shared/helpers.ts), since a
 * client-side check alone could never be trusted for an admin action. */
export function AdminRoute() {
  const { configured, session, role, loading } = useAuth();
  const location = useLocation();

  if (!configured) {
    return (
      <div className="page page-narrow">
        <header className="page-head">
          <div>
            <h1>Administration</h1>
            <p>This area is restricted to authorised administrators.</p>
          </div>
        </header>
        <Alert kind="info">
          Sign-in is not configured for this deployment, so administration is closed. To open it, connect a Supabase
          project with <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code>, and give an account the{' '}
          <code>admin</code> role in <code>profiles</code>. <Link to="/dashboard">Return to the overview</Link>.
        </Alert>
      </div>
    );
  }
  if (loading) return <Spinner label="Checking permissions…" />;
  if (!session) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (role !== 'admin') {
    return (
      <div className="page page-narrow">
        <Alert kind="error">Your account does not have administrator access.</Alert>
      </div>
    );
  }
  return <Outlet />;
}
