// Connexion (§5.2) — e-mail OU téléphone + mot de passe, dans le champ unique.
// Conforme README 29/10 : identifiant texte, X haut du formulaire (retour à la présentation),
// titre et bouton centrés, « Mot de passe oublié ? » à droite du bouton.
// Corrections 01/11 : le X referme la MODALE de connexion (retour direct à la présentation) ;
// l'écran « Mot de passe oublié » s'affiche COMME le formulaire de connexion (même carte de
// dialogue, aucun écran blanc), SANS bouton X, avec « Retour à la connexion » fonctionnel.
import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { ApiError } from '../../api/client';
import { authApi } from '../../api/endpoints';
import { Alert, Button } from '../../components/ui';

interface LoginPageProps {
  /** Présent en modale (page de présentation) : le X referme la fenêtre, sans navigation. */
  onClose?: () => void;
}

/** Petite bascule œil (afficher/masquer la saisie) — pas de texte, une ICÔNE (correction). */
function PwToggle({ shown, onClick }: { shown: boolean; onClick: () => void }) {
  return (
    <button type="button" className="field__pw-toggle" onClick={onClick} aria-label={shown ? 'Masquer' : 'Afficher'} title={shown ? 'Masquer' : 'Afficher'}>
      {shown ? (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
          strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
          <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
          <path d="M14.12 14.12a3 3 0 1 1-4.24-4.24" />
          <line x1="1" y1="1" x2="23" y2="23" />
        </svg>
      ) : (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
          strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
          <circle cx="12" cy="12" r="3" />
        </svg>
      )}
    </button>
  );
}

export function LoginPage({ onClose }: LoginPageProps = {}) {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [pwShown, setPwShown] = useState(false);
  // Mot de passe oublié : parcours intégré AU MÊME ENDROIT que la connexion (aucun écran blanc).
  const [forgotMode, setForgotMode] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');
  const forgotStatus: Record<string, string> = {
    sent: 'Un nouveau mot de passe vient de partir à cette adresse : relisez-la.',
    received: 'Un nouveau mot de passe vient de partir à cette adresse : relisez-la.',
    failed: "Échec d'envoi au fournisseur e-mail. Votre mot de passe n'a pas changé — réessayez.",
    not_configured: "Aucun serveur e-mail n'est configuré sur cette instance : aucun changement effectué.",
    no_email: 'Aucun e-mail pour ce compte (créé par téléphone) — contactez le support.',
  };
  const [forgotMsg, setForgotMsg] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const isClientOnly = (list: string[]) => list.length === 1 && list[0] === 'client';

  // Aucune redirection automatique : l'accès à une interface n'est ouvert qu'après
  // une authentification réussie depuis ce formulaire (ou la connexion explicite).

  const submitLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await login(identifier.trim(), password);
      const from = (location.state as { from?: string } | null)?.from ?? '/dashboard';
      const me = await authApi.me().catch(() => null);
      const target = me && isClientOnly(me.roles) && from === '/dashboard'
        ? '/espace-client/tableau-de-bord'
        : from;
      navigate(target, { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Connexion impossible — réessayez.');
    } finally {
      setBusy(false);
    }
  };

  const submitForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    setForgotMsg('');
    try {
      const res = await authApi.forgotPassword(forgotEmail.trim());
      setForgotMsg(forgotStatus[res.status ?? 'failed'] ?? forgotStatus.failed);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Demande impossible — réessayez. Aucun mot de passe n'a été modifié.");
    } finally {
      setBusy(false);
    }
  };

  // X du formulaire : en modale, fermer la fenêtre (retour à la présentation) ;
  // sur /login, retourner à la page de présentation.
  const closeToPresentation = () => {
    if (onClose) { onClose(); return; }
    navigate('/', { replace: true });
  };

  /* --------- Écran « Mot de passe oublié » (§5.2) : AFFICHÉ COMME LA CONNEXION --------- */
  if (forgotMode) {
    return (
      <div className="auth-page auth-page--dialog">
        <form className="auth-card auth-card--dialog auth-card--forgot" onSubmit={submitForgot}>
          <h1>Mot de passe oublié</h1>
          <p className="auth-card__lead">
            Indiquez votre adresse e-mail : un nouveau mot de passe est créé et envoyé automatiquement.
          </p>
          {error ? <Alert kind="error">{error}</Alert> : null}
          {forgotMsg ? <Alert kind="success">{forgotMsg}</Alert> : null}
          <label className="field" style={{ textAlign: 'left' }}>
            <span>Adresse e-mail *</span>
            <input id="forgot-identifier" name="email" type="text" inputMode="email" value={forgotEmail}
              onChange={(e) => setForgotEmail(e.target.value)} required autoComplete="email"
              placeholder="vous@exemple.com" />
          </label>
          <div className="auth-actions auth-actions--center">
            <Button type="submit" className="auth-btn--next" disabled={busy || !forgotEmail.trim()}>
              Recevoir un nouveau mot de passe
            </Button>
          </div>
          <p className="auth-card__footer" style={{ textAlign: 'center' }}>
            <Link to="/login" className="linklike" onClick={(e) => { e.preventDefault(); setForgotMode(false); }}>← Retour à la connexion</Link>
          </p>
        </form>
      </div>
    );
  }

  /* --------- Connexion --------- */
  return (
    <div className="auth-page auth-page--dialog">
      <form className="auth-card auth-card--dialog" onSubmit={submitLogin}>
        <button type="button" className="auth-x" onClick={closeToPresentation} aria-label="Fermer et retourner à la présentation">×</button>
        <h1 style={{ textAlign: 'center' }}>Connexion</h1>
        <p className="auth-card__lead" style={{ textAlign: 'center' }}>Accédez à votre espace ALL BUSINESS.</p>
        {error ? <Alert kind="error">{error}</Alert> : null}
        <label className="field" style={{ textAlign: 'left' }}>
          <span>E-mail ou téléphone *</span>
          <input id="login-identifier" name="identifier" type="text" value={identifier}
            onChange={(e) => setIdentifier(e.target.value)} required autoComplete="username"
            inputMode="email" placeholder="vous@exemple.com ou 06 111 11 22" />
        </label>
        <label className="field" style={{ textAlign: 'left' }}>
          <span>Mot de passe *</span>
          <span className="field__pw-wrap" style={{ position: 'relative', display: 'flex' }}>
            <input id="field-password" name="password" type={pwShown ? 'text' : 'password'} value={password}
              onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password"
              placeholder="Votre mot de passe" />
            <PwToggle shown={pwShown} onClick={() => setPwShown(!pwShown)} />
          </span>
        </label>
        {/* Bouton réduit + « Mot de passe oublié ? » sur la même ligne, à droite (29/10) */}
        <div className="login-row">
          <Button type="submit" className="login-row__btn" disabled={busy}>
            {busy ? 'Connexion…' : 'Se connecter'}
          </Button>
          <Link to="/forgot" className="auth-forgot-link" onClick={(e) => { e.preventDefault(); setForgotMode(true); }}>
            Mot de passe oublié ?
          </Link>
        </div>
        <div className="auth-oauth">
          <div className="auth-oauth__sep"><span>ou</span></div>
          <Button type="button" variant="secondary" className="auth-oauth__google" disabled title="Disponible après configuration de GOOGLE_CLIENT_ID">
            Continuer avec Google (bientôt)
          </Button>
        </div>
      </form>
    </div>
  );
}
