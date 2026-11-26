// Paramètres — compte, sécurité et mot de passe, notifications, affichage.
import { useState } from 'react';
import { Bell, CheckCircle2, LockKeyhole, Mail, Monitor, Moon, Sun } from 'lucide-react';
import { ApiError } from '../../api/client';
import { authApi, usersApi } from '../../api/endpoints';
import { useAuth } from '../../auth/AuthContext';
import { getStoredTheme, storeTheme, type ThemeChoice } from '../../styles/theme';
import {
  CAlert,
  CPageHead,
  CPanel,
  displayName,
  errorMessage,
} from './client-ui';

const THEMES: { value: ThemeChoice; label: string; hint: string; icon: typeof Sun }[] = [
  { value: 'light', label: 'Clair', hint: 'Fond ivoire et accents émeraude', icon: Sun },
  { value: 'dark', label: 'Sombre', hint: 'Confort de lecture le soir', icon: Moon },
  { value: 'system', label: 'Système', hint: 'Suit le réglage de l’appareil', icon: Monitor },
];

const NOTIF_KEY = 'ab_cp_notification_prefs';
const DEFAULT_NOTIFS = { inApp: true, email: true, sms: false };

function readNotifs() {
  try {
    const value = JSON.parse(localStorage.getItem(NOTIF_KEY) ?? '{}') as Partial<typeof DEFAULT_NOTIFS>;
    return { ...DEFAULT_NOTIFS, ...value };
  } catch {
    return DEFAULT_NOTIFS;
  }
}

export function ClientSettingsPage() {
  const { user } = useAuth();
  const [theme, setTheme] = useState<ThemeChoice>(() => getStoredTheme());
  const [notifs, setNotifs] = useState(() => readNotifs());
  const [info, setInfo] = useState('');
  const [error, setError] = useState('');

  const [pw, setPw] = useState({ current: '', next: '', confirm: '' });
  const [pwBusy, setPwBusy] = useState(false);
  const [pwError, setPwError] = useState('');
  const [pwInfo, setPwInfo] = useState('');

  const [emailForm, setEmailForm] = useState({ password: '', email: '' });
  const [emailStage, setEmailStage] = useState<'idle' | 'awaiting'>('idle');
  const [emailCode, setEmailCode] = useState('');
  const [emailBusy, setEmailBusy] = useState(false);
  const [emailError, setEmailError] = useState('');
  const [emailInfo, setEmailInfo] = useState('');

  const pickTheme = (choice: ThemeChoice) => {
    setTheme(choice);
    storeTheme(choice);
    window.dispatchEvent(new CustomEvent('cp-theme-changed'));
    void usersApi.updateMe({ theme: choice }).catch(() => undefined);
    setInfo('Préférence d’affichage enregistrée.');
  };

  const toggleNotif = (key: keyof typeof DEFAULT_NOTIFS) => {
    const next = { ...notifs, [key]: !notifs[key] };
    setNotifs(next);
    localStorage.setItem(NOTIF_KEY, JSON.stringify(next));
    setInfo('Préférences de notifications enregistrées.');
  };

  const changePassword = async (event: React.FormEvent) => {
    event.preventDefault();
    setPwError('');
    setPwInfo('');
    if (pw.next !== pw.confirm) {
      setPwError('La confirmation ne correspond pas au nouveau mot de passe.');
      return;
    }
    if (pw.next.length < 10 || !/[A-Z]/.test(pw.next) || !/[0-9]/.test(pw.next)) {
      setPwError('10 caractères minimum, avec au moins une majuscule et un chiffre.');
      return;
    }
    setPwBusy(true);
    try {
      await authApi.changePassword(pw.current, pw.next);
      setPw({ current: '', next: '', confirm: '' });
      setPwInfo('Mot de passe modifié. Les autres sessions ont été fermées.');
    } catch (err) {
      setPwError(err instanceof ApiError ? err.message : 'Changement de mot de passe refusé.');
    } finally {
      setPwBusy(false);
    }
  };

  const requestEmail = async (event: React.FormEvent) => {
    event.preventDefault();
    setEmailError('');
    setEmailInfo('');
    setEmailBusy(true);
    try {
      await usersApi.requestEmailChange(emailForm.password, emailForm.email.trim());
      setEmailStage('awaiting');
      setEmailInfo(`Un code a été envoyé à ${emailForm.email.trim()}. Saisissez-le pour confirmer le changement.`);
    } catch (err) {
      setEmailError(errorMessage(err, 'Demande refusée.'));
    } finally {
      setEmailBusy(false);
    }
  };

  const confirmEmail = async (event: React.FormEvent) => {
    event.preventDefault();
    setEmailError('');
    setEmailInfo('');
    setEmailBusy(true);
    try {
      const res = await usersApi.confirmEmailChange(emailCode.trim());
      setEmailStage('idle');
      setEmailCode('');
      setEmailForm({ password: '', email: '' });
      setEmailInfo(`Adresse mise à jour : ${res.email}.`);
    } catch (err) {
      setEmailError(errorMessage(err, 'Code invalide ou expiré.'));
    } finally {
      setEmailBusy(false);
    }
  };

  return (
    <>
      <CPageHead
        eyebrow="Mon compte"
        title="Paramètres"
        subtitle="Sécurité, adresse e-mail, notifications et apparence de votre espace client."
      />

      {error ? <CAlert kind="error">{error}</CAlert> : null}
      {info ? <CAlert kind="success">{info}</CAlert> : null}

      <div className="cp-detail-grid">
        <div className="cp-stack">
          <CPanel title="Compte" subtitle="Informations de connexion.">
            <div className="cp-kv"><span>Nom affiché</span><strong>{displayName(user)}</strong></div>
            <div className="cp-kv"><span>Adresse e-mail</span><strong>{user?.email || '—'}</strong></div>
            <div className="cp-kv"><span>Téléphone</span><strong>{user?.phone || '—'}</strong></div>
            <div className="cp-kv"><span>Type de compte</span><strong>Client particulier</strong></div>
            <div className="cp-kv"><span>Statut</span><strong>{user?.status === 'active' ? 'Actif' : user?.status}</strong></div>
          </CPanel>

          <CPanel title="Sécurité et mot de passe" subtitle="Choisissez un mot de passe robuste." action={<LockKeyhole size={17} />}>
            {pwInfo ? <CAlert kind="success">{pwInfo}</CAlert> : null}
            {pwError ? <CAlert kind="error">{pwError}</CAlert> : null}
            <form onSubmit={changePassword}>
              <label className="cp-field">
                <span>Mot de passe actuel *</span>
                <input type="password" className="cp-input" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} autoComplete="current-password" required />
              </label>
              <div className="cp-form-grid">
                <label className="cp-field">
                  <span>Nouveau mot de passe *</span>
                  <input type="password" className="cp-input" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} autoComplete="new-password" required />
                </label>
                <label className="cp-field">
                  <span>Confirmation *</span>
                  <input type="password" className="cp-input" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} autoComplete="new-password" required />
                </label>
              </div>
              <p className="cp-hint">10 caractères minimum, une majuscule et un chiffre.</p>
              <button type="submit" className="cp-btn cp-btn--primary" style={{ marginTop: 10 }} disabled={pwBusy || !pw.current || !pw.next || !pw.confirm}>
                {pwBusy ? 'Modification…' : 'Modifier le mot de passe'}
              </button>
            </form>
          </CPanel>

          <CPanel title="Adresse e-mail" subtitle="Changement sécurisé avec code de vérification." action={<Mail size={17} />}>
            {emailInfo ? <CAlert kind="info">{emailInfo}</CAlert> : null}
            {emailError ? <CAlert kind="error">{emailError}</CAlert> : null}
            {emailStage === 'idle' ? (
              <form onSubmit={requestEmail}>
                <div className="cp-form-grid">
                  <label className="cp-field">
                    <span>Mot de passe actuel *</span>
                    <input type="password" className="cp-input" value={emailForm.password} onChange={(e) => setEmailForm({ ...emailForm, password: e.target.value })} required />
                  </label>
                  <label className="cp-field">
                    <span>Nouvelle adresse e-mail *</span>
                    <input type="email" className="cp-input" value={emailForm.email} onChange={(e) => setEmailForm({ ...emailForm, email: e.target.value })} required />
                  </label>
                </div>
                <button type="submit" className="cp-btn cp-btn--secondary" disabled={emailBusy || !emailForm.password || !emailForm.email}>Recevoir le code</button>
              </form>
            ) : (
              <form onSubmit={confirmEmail}>
                <label className="cp-field">
                  <span>Code reçu sur la nouvelle adresse *</span>
                  <input className="cp-input" value={emailCode} onChange={(e) => setEmailCode(e.target.value.replace(/[^0-9]/g, ''))} placeholder="123456" required />
                </label>
                <div className="cp-row">
                  <button type="submit" className="cp-btn cp-btn--primary" disabled={emailBusy || emailCode.length < 4}>{emailBusy ? 'Vérification…' : 'Confirmer'}</button>
                  <button type="button" className="cp-btn cp-btn--ghost" onClick={() => { setEmailStage('idle'); setEmailError(''); setEmailInfo(''); }}>Annuler</button>
                </div>
              </form>
            )}
          </CPanel>
        </div>

        <div className="cp-stack">
          <CPanel title="Préférences d'affichage" subtitle="Appliqué immédiatement à tout l'espace client.">
            <div className="cp-theme-options">
              {THEMES.map((t) => {
                const Icon = t.icon;
                return (
                  <button key={t.value} type="button" className={`cp-theme-option${theme === t.value ? ' is-active' : ''}`} onClick={() => pickTheme(t.value)} aria-pressed={theme === t.value}>
                    <span className="cp-row"><Icon size={15} /><strong>{t.label}</strong>{theme === t.value ? <CheckCircle2 size={14} style={{ marginLeft: 'auto', color: 'var(--cp-primary)' }} /> : null}</span>
                    <small>{t.hint}</small>
                  </button>
                );
              })}
            </div>
          </CPanel>

          <CPanel title="Notifications" subtitle="Choisissez les canaux que vous souhaitez utiliser." action={<Bell size={17} />}>
            {([
              ['inApp', 'Notifications dans l’application', 'Statuts des demandes, missions et paiements.'],
              ['email', 'Notifications par e-mail', 'Selon l’adresse vérifiée de votre compte.'],
              ['sms', 'Notifications par SMS', 'Disponible lorsque le canal SMS est configuré.'],
            ] as const).map(([key, label, hint]) => (
              <label key={key} style={{ display: 'flex', alignItems: 'flex-start', gap: 10, padding: '10px 0', borderBottom: '1px solid var(--cp-line)', cursor: 'pointer' }}>
                <input type="checkbox" checked={notifs[key]} onChange={() => toggleNotif(key)} style={{ marginTop: 3 }} />
                <span>
                  <strong style={{ display: 'block', fontSize: 12.9 }}>{label}</strong>
                  <small className="cp-hint">{hint}</small>
                </span>
              </label>
            ))}
            <p className="cp-hint" style={{ marginTop: 10 }}>Les préférences de notifications sont conservées sur cet appareil. Les alertes critiques de sécurité restent toujours actives.</p>
          </CPanel>

          <CPanel title="Confidentialité" subtitle="Données et documents.">
            <p className="cp-hint">
              Vos dossiers ne sont visibles que par vous et les agents autorisés. Les pièces KYC sont stockées de façon privée et chaque consultation est journalisée.
            </p>
          </CPanel>
        </div>
      </div>
    </>
  );
}
