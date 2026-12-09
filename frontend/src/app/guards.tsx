// Gardes de routes — la Vérification fine se fait toujours côté backend (R8).
import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { Empty } from '../components/ui';

export function RequireAuth({ children }: { children: ReactNode }) {
  const { status } = useAuth();
  const location = useLocation();
  if (status === 'loading') {
    return <div className="route-loading" style={{ padding: 32 }}>Vérification de la session…</div>;
  }
  if (status === 'anonymous') {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }
  return <>{children}</>;
}

export function RequireClientParticulier({ children }: { children: ReactNode }) {
  const { status, roles } = useAuth();
  if (status === 'loading') {
    return <div className="route-loading" style={{ padding: 32 }}>Vérification de la session…</div>;
  }
  if (status === 'anonymous') return <Navigate to="/login" replace />;
  if (!roles.includes('client')) return <Navigate to="/dashboard" replace />;
  return <>{children}</>;
}

export function RequireClientEntreprise({ children }: { children: ReactNode }) {
  const { status, roles } = useAuth();
  if (status === 'loading') {
    return <div className="route-loading" style={{ padding: 32 }}>Vérification de la session…</div>;
  }
  if (status === 'anonymous') return <Navigate to="/login" replace />;
  if (!roles.includes('client_company')) return <Navigate to="/dashboard" replace />;
  return <>{children}</>;
}

export function RequireAgentCallCenter({ children }: { children: ReactNode }) {
  const { status, roles } = useAuth();
  if (status === 'loading') {
    return <div className="route-loading" style={{ padding: 32 }}>Vérification de la session…</div>;
  }
  if (status === 'anonymous') return <Navigate to="/login" replace />;
  if (!roles.includes('agent_call') && !roles.includes('supervisor_call')) {
    return <Navigate to="/dashboard" replace />;
  }
  return <>{children}</>;
}

export function RequireOpsManager({ children }: { children: ReactNode }) {
  const { status, roles } = useAuth();
  if (status === 'loading') {
    return <div className="route-loading" style={{ padding: 32 }}>Vérification de la session…</div>;
  }
  if (status === 'anonymous') return <Navigate to="/login" replace />;
  if (!roles.includes('ops_manager') && !roles.includes('admin')) {
    return <Navigate to="/dashboard" replace />;
  }
  return <>{children}</>;
}

export function RequireFinance({ children }: { children: ReactNode }) {
  const { status, roles } = useAuth();
  if (status === 'loading') {
    return <div className="route-loading" style={{ padding: 32 }}>Vérification de la session…</div>;
  }
  if (status === 'anonymous') return <Navigate to="/login" replace />;
  if (!roles.includes('finance_validator') && !roles.includes('agent_finance') && !roles.includes('admin')) {
    return <Navigate to="/dashboard" replace />;
  }
  return <>{children}</>;
}

export function RequirePermission({ permission, children }: { permission: string | string[]; children: ReactNode }) {
  const needed = Array.isArray(permission) ? permission : [permission];
  const { status, permissions } = useAuth();
  if (status === 'loading') {
    return <div className="route-loading" style={{ padding: 32 }}>Vérification de la session…</div>;
  }
  if (status === 'anonymous') return <Navigate to="/login" replace />;
  if (!permissions.some((p) => needed.includes(p))) {
    return <Empty>Cette section vous est inaccessible (permission « {permission} » requise).</Empty>;
  }
  return <>{children}</>;
}
