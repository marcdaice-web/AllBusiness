// Paramètres du compte -- ALL BUSINESS : sécurité, e-mail, apparence.
import { useEffect, useState } from 'react';
import { ApiError } from '../../api/client';
import { authApi, usersApi } from '../../api/endpoints';
import { useAuth } from '../../auth/AuthContext';
import { Alert, Button, Input, PageHeader } from '../../components/ui';
import { applyTheme, getStoredTheme, storeTheme, type ThemeChoice } from '../../styles/theme';

const THEME_OPTIONS: { value: ThemeChoice; label: string; hint: string }[] = [
  { value: 'light', label: 'Clair', hint: 'Interface claire en toutes circonstances' },
  { value: 'dark', label: 'Sombre', hint: 'Interface sombre, confort de lecture' },
  { value: 'system', label: 'Système', hint: "Suit le réglage de votre appareil" },
];

export function AccountSettingsPage() {
  const { user, refresh } = useAuth();

  const [pw, setPw] = useState({ current: '', next: '', confirm: '' });
  const [pwBusy, setPwBusy] = useState(false);
  const [pwError, setPwError] = useState('');
  const [pwInfo, setPwInfo] = useState('');

  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwError('');
    setPwInfo('');
    if (pw.next !== pw.confirm) {
      setPwError('La confirmation ne correspond pas au nouveau mot de passe.');
      return;
    }
    if (!/[A-Z]/.test(pw.next) || !/[0-9]/.test(pw.next) || pw.next.length < 10) {
      setPwError('10 caractères minimum, avec au moins une majuscule et un chiffre.');
      return;
    }
    setPwBusy(true);
    try {
      await authApi.changePassword(pw.current, pw.next);
      setPw({ current: '', next: '', confirm: '' });
      setPwInfo('Mot de passe modifié.');
    } catch (err) {
      setPwError(err instanceof ApiError ? err.message : 'Changement de mot de passe refus.');
    } finally {
      setPwBusy(false);
    }
  };

  const [emailForm, setEmailForm] = useState({ currentPassword: '', newEmail: '' });
  const [emailCode, setEmailCode] = useState('');
  const [emailStage, setEmailStage] = useState<'idle' | 'awaiting'>('idle');
  const [emailBusy, setEmailBusy] = useState(false);
  const [emailError, setEmailError] = useState('');
  const [emailInfo, setEmailInfo] = useState('');

  const requestEmailChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setEmailError('');
    setEmailInfo('');
    setEmailBusy(true);
    try {
      const res = await usersApi.requestEmailChange(emailForm.currentPassword, emailForm.newEmail.trim());
      setEmailStage('awaiting');
      setEmailInfo(
        `Code de Vérification envoyé  ${res.pendingEmail ?? emailForm.newEmail.trim()} : ouvrez cette boîte ` +
        'et saisissez le code ci-dessous pour confirmer (5.2).',
      );
      setPwError('');
    } catch (err) {
      setEmailError(err instanceof ApiError ? err.message : 'Demande refuse.');
    } finally {
      setEmailBusy(false);
    }
  };

  const confirmEmailChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setEmailError('');
    setEmailInfo('');
    setEmailBusy(true);
    try {
      const res = await usersApi.confirmEmailChange(emailCode.trim());
      setEmailStage('idle');
      setEmailForm({ currentPassword: '', newEmail: '' });
      setEmailCode('');
      setEmailInfo(`Adresse mise  jour : ${res.email}.`);
      await refresh();
    } catch (err) {
      setEmailError(err instanceof ApiError ? err.message : 'Confirmation refuse -- vérifiez le code.');
    } finally {
      setEmailBusy(false);
    }
  };

  // Le mode sombre n'est activé que si l'utilisateur l'a choisi explicitement.
  // Le réglage 'system' ne force pas le thème à la connexion : il suit le
  // périphérique, mais l'ouverture de la rubrique ne force pas le sombre.
  const [theme, setTheme] = useState<ThemeChoice>(() => {
    const stored = getStoredTheme();
    if (stored === 'light' || stored === 'dark' || stored === 'system') return stored;
    return 'system';
  });

  const pickTheme = (choice: ThemeChoice) => {
    setTheme(choice);
    storeTheme(choice);
    void usersApi.updateMe({ theme: choice }).catch(() => undefined);
  };

  return (
    <>
      <PageHeader
        title="Paramètres du compte"
        subtitle="Sécurité, adresse e-mail et apparence -- propres  votre compte (5.2)."
      />

      <section className="card">
        <h2>Apparence</h2>
        <p className="card-note">Le choix est appliqu immdiatement et CONSERVÉ sur votre compte.</p>
        <div className="theme-picker">
          {THEME_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              className={`theme-option${theme === opt.value ? ' theme-option--active' : ''}`}
              onClick={() => pickTheme(opt.value)}
              aria-pressed={theme === opt.value}
            >
              <strong>{opt.label}</strong>
              <small>{opt.hint}</small>
            </button>
          ))}
        </div>
      </section>

      <section className="card">
        <h2>Changer le mot de passe (5.2)</h2>
        {pwInfo ? <Alert kind="success">{pwInfo}</Alert> : null}
        {pwError ? <Alert kind="error">{pwError}</Alert> : null}
        <form onSubmit={changePassword}>
          <Input
            label="Mot de passe actuel"
            type="password"
            autoComplete="current-password"
            required
            value={pw.current}
            onChange={(v) => setPw({ ...pw, current: v })}
          />
          <div className="row-form">
            <Input
              label="Nouveau mot de passe"
              type="password"
              autoComplete="new-password"
              required
              value={pw.next}
              onChange={(v) => setPw({ ...pw, next: v })}
            />
            <Input
              label="Confirmation"
              type="password"
              autoComplete="new-password"
              required
              value={pw.confirm}
              onChange={(v) => setPw({ ...pw, confirm: v })}
            />
          </div>
          <Button type="submit" disabled={pwBusy || !pw.current || !pw.next || !pw.confirm}>
            {pwBusy ? 'Modification...' : 'Modifier le mot de passe'}
          </Button>
        </form>
      </section>

      <section className="card">
        <h2>Adresse e-mail</h2>
        <p className="card-note">
          Adresse actuelle : <strong>{user?.email ?? '-- non renseigne --'}</strong>
          {user?.email ? (user.emailVerified ? '  vrifie' : '  non vrifie') : ' -- aucune Vérification effectuée'}
        </p>
        {emailInfo ? <Alert kind="info">{emailInfo}</Alert> : null}
        {emailError ? <Alert kind="error">{emailError}</Alert> : null}
        {emailStage === 'idle' ? (
          <form onSubmit={requestEmailChange}>
            <div className="row-form">
              <Input
                label="Mot de passe actuel (confirmation d'identit)"
                type="password"
                autoComplete="current-password"
                required
                value={emailForm.currentPassword}
                onChange={(v) => setEmailForm({ ...emailForm, currentPassword: v })}
              />
              <Input
                label="Nouvelle adresse e-mail"
                type="email"
                required
                value={emailForm.newEmail}
                onChange={(v) => setEmailForm({ ...emailForm, newEmail: v })}
              />
            </div>
            <Button type="submit" disabled={emailBusy || !emailForm.currentPassword || !emailForm.newEmail.trim()}>
              {emailBusy ? 'Envoi...' : 'Recevoir le code de Vérification'}
            </Button>
          </form>
        ) : (
          <form onSubmit={confirmEmailChange}>
            <Input
              label="Code Reçu sur la nouvelle adresse (4  8 chiffres)"
              required
              value={emailCode}
              onChange={(v) => setEmailCode(v.replace(/[^0-9]/g, ''))}
              placeholder="123456"
            />
            <Button type="submit" disabled={emailBusy || emailCode.trim().length < 4}>
              {emailBusy ? 'Vérification...' : 'Confirmer la nouvelle adresse'}
            </Button>
            <span style={{ width: 10, display: 'inline-block' }} />
            <Button variant="ghost" onClick={() => { setEmailStage('idle'); setEmailError(''); setEmailInfo(''); }}>
              Annuler
            </Button>
          </form>
        )}
      </section>
    </>
  );
}
