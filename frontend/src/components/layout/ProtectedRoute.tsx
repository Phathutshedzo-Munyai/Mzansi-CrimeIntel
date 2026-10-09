import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { Spinner } from '@/components/ui/Spinner';

export function ProtectedRoute() {
  const { session, loading } = useAuth();

  if (loading) return <Spinner label="Checking session…" />;
  if (!session) return <Navigate to="/login" replace />;
  return <Outlet />;
}
