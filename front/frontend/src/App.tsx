// Racine applicative — le layout réel est AppRouter (app/router.tsx).
import { tokenStore } from './api/client';
import { useAuth } from './auth/AuthContext';
import { AppRouter } from './app/router';

export function App() {
  // Garantit que les 401 déconnectent et redirigent vers /login.
  tokenStore.setUnauthorizedHandler(() => window.location.assign('/login'));
  void useAuth;
  return <AppRouter />;
}
