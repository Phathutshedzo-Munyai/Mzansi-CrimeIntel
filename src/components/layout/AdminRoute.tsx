import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { Spinner } from '@/components/ui/Spinner';
import { Alert } from '@/components/ui/Alert';

/** Client-side gate only, for navigation UX -- the real enforcement is
 * server-side in the admin-retrain/admin-dataset edge functions'
 * requireAdmin() check (see supabase/functions/_shared/helpers.ts), since a
 * client-side check alone could never be trusted for an admin action. */
export function AdminRoute() {
  const { session, role, loading } = useAuth();

  if (loading) return <Spinner label="Checking permissions…" />;
  if (!session) return <Navigate to="/login" replace />;
  if (role !== 'admin') return <Alert kind="error">You need admin access to view this page.</Alert>;
  return <Outlet />;
}
