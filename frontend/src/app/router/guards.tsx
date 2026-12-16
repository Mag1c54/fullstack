import { Navigate, Outlet } from 'react-router-dom';
import { useSessionStore } from '@/entities/session/model';

export function ProtectedRoute() {
  const token = useSessionStore((s) => s.accessToken);
  if (!token) return <Navigate to="/login" replace />;
  return <Outlet />;
}

export function PublicOnlyRoute() {
  const token = useSessionStore((s) => s.accessToken);
  if (token) return <Navigate to="/dashboard" replace />;
  return <Outlet />;
}
