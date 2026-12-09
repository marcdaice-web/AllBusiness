// Contexte d'authentification — la session est revérifiée côté serveur au chargement.
// Les permissions affichées AIDENT seulement : l'autorisation réelle est faite par le backend (R8).
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ApiError, apiRequest, renewSession, tokenStore } from '../api/client';
import { authApi, type MeResponse, type UserProfile } from '../api/endpoints';

interface AuthState {
  user: UserProfile | null;
  roles: string[];
  permissions: string[];
  status: 'loading' | 'authenticated' | 'anonymous';
  login: (identifier: string, password: string) => Promise<void>;
  loginWithGoogle: (credential: string) => Promise<void>;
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
  loginWithGoogle: async () => undefined,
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
    // Aucun jeton d'accès en mémoire (poste redémarré, onglet rouvert après expiration) :
    // le cookie de renouvellement permet de restaurer la session sans redemander le mot de passe.
    if (!tokenStore.get() && !(await renewSession())) {
      setSessionStatus('anonymous');
      return;
    }

    // Coupure réseau passagère : on réessaie avant de conclure quoi que ce soit.
    // Seule une réponse 401 explicite détruit la session locale.
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        const me = await apiRequest<MeResponse>('/auth/me');
        setState({ user: me, roles: me.roles, permissions: me.permissions });
        setSessionStatus('authenticated');
        return;
      } catch (err) {
        const expired = err instanceof ApiError && err.status === 401;
        if (expired) {
          tokenStore.set(null);
          setState(empty);
          setSessionStatus('anonymous');
          return;
        }
        if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 600 * (attempt + 1)));
      }
    }
    // Serveur/ réseau indisponible : ne pas effacer le jeton — la session reprendra
    // dès que la plateforme répondra, sans perte de données ni nouvelle connexion.
    setSessionStatus('anonymous');
  };

  useEffect(() => {
    void refresh();
  }, []);

  // Un 401 définitif (après tentative de renouvellement) ramène à la connexion
  // sans rechargement complet, en conservant la page en cours dans l'URL.
  useEffect(() => {
    tokenStore.setUnauthorizedHandler(() => {
      setState(empty);
      setSessionStatus('anonymous');
    });
    return () => tokenStore.setUnauthorizedHandler(null);
  }, []);

  // Réapplication des préférences d'accessibilité à chaque changement de session.
  useEffect(() => {
    const prefs = state.user?.accessibility;
    const root = document.documentElement;
    root.dataset.a11yLarge = prefs?.largeText ? '1' : '0';
    root.dataset.a11yContrast = prefs?.highContrast ? '1' : '0';
    root.dataset.a11yReduce = prefs?.reduceMotion ? '1' : '0';
    root.dataset.a11yLinks = prefs?.underlineLinks ? '1' : '0';
  }, [state.user]);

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

  const loginWithGoogle = async (credential: string) => {
    const res = await authApi.google(credential);
    tokenStore.set(res.accessToken);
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
      loginWithGoogle,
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
