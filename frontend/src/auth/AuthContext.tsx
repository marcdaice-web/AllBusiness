// Contexte d'authentification — la session est revérifiée côté serveur au chargement.
// Les permissions affichées AIDENT seulement : l'autorisation réelle est faite par le backend (R8).
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { apiRequest, tokenStore } from '../api/client';
import { authApi, type MeResponse, type UserProfile } from '../api/endpoints';

interface AuthState {
  user: UserProfile | null;
  roles: string[];
  permissions: string[];
  status: 'loading' | 'authenticated' | 'anonymous';
  login: (identifier: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
  can: (...permissions: string[]) => boolean;
  hasAnyRole: (...roles: string[]) => boolean;
}

const empty: AuthState = {
  user: null,
  roles: [],
  permissions: [],
  status: 'loading',
  login: async () => undefined,
  logout: async () => undefined,
  refresh: async () => undefined,
  can: () => false,
  hasAnyRole: () => false,
};

const AuthContext = createContext<AuthState>(empty);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<Pick<AuthState, 'user' | 'roles' | 'permissions'>>(empty);
  const [sessionStatus, setSessionStatus] = useState<AuthState['status']>(
    tokenStore.get() ? 'loading' : 'anonymous',
  );

  const refresh = async () => {
    if (!tokenStore.get()) {
      setSessionStatus('anonymous');
      return;
    }
    try {
      const me = await apiRequest<MeResponse>('/auth/me');
      setState({ user: me, roles: me.roles, permissions: me.permissions });
      setSessionStatus('authenticated');
    } catch {
      tokenStore.set(null);
      setState(empty);
      setSessionStatus('anonymous');
    }
  };

  useEffect(() => {
    void refresh();
  }, []);

  const login = async (identifier: string, password: string) => {
    const res = await authApi.login(identifier, password);
    tokenStore.set(res.accessToken);
    // Rôles/permissions peuvent être imbriqués dans `user` (réponse actuelle) ou
    // au premier niveau (anciennes réponses) — on lit les deux avec repli.
    const roles = res.user?.roles ?? res.roles ?? [];
    const permissions = res.user?.permissions ?? res.permissions ?? [];
    setState({ user: res.user, roles, permissions });
    setSessionStatus('authenticated');
  };

  const logout = async () => {
    try {
      await authApi.logout();
    } catch {
      /* la déconnexion locale prime */
    }
    tokenStore.set(null);
    setState(empty);
    setSessionStatus('anonymous');
  };

  const value = useMemo<AuthState>(
    () => ({
      user: state.user,
      roles: state.roles,
      permissions: state.permissions,
      status: sessionStatus,
      login,
      logout,
      refresh,
      can: (...needed: string[]) => state.permissions.some((p) => needed.includes(p)),
      hasAnyRole: (...needed: string[]) => state.roles.some((r) => needed.includes(r)),
    }),
    [state, sessionStatus],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  return useContext(AuthContext);
}
