import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { AppRouter } from './app/router';
import { AuthProvider } from './auth/AuthContext';
import './styles/theme';
import './styles/preferences';
import './components/ui/ui.css';
import './styles/global.css';
import './styles/preferences.css';

// Point d'entrée : session, navigation, paragraphe — aucune donnée privée dans le cache global.
// Toute donnée privée reste côté serveur, sauf le token de session (exigé par l'architecture §18).
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AuthProvider>
      <BrowserRouter>
        <AppRouter />
      </BrowserRouter>
    </AuthProvider>
  </StrictMode>,
);
