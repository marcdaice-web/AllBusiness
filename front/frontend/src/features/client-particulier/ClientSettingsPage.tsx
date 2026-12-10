// Paramètres — compte, accessibilité, notifications, affichage.
import { useEffect, useState } from 'react';
import { Accessibility, Bell, CheckCircle2, Monitor, Moon, Save, Sun } from 'lucide-react';
import { usersApi, type AccessibilityPrefs } from '../../api/endpoints';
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

const A11Y_LABELS: { key: keyof AccessibilityPrefs; label: string; hint: string }[] = [
  { key: 'largeText', label: 'Texte agrandi', hint: 'Augmente la taille du texte dans tout votre espace.' },
  { key: 'highContrast', label: 'Contraste renforcé', hint: 'Renforce les bordures et les couleurs pour une meilleure lisibilité.' },
  { key: 'reduceMotion', label: 'Réduire les animations', hint: 'Limite les transitions et effets de mouvement.' },
  { key: 'underlineLinks', label: 'Souligner les liens', hint: 'Rend les liens plus faciles à repérer.' },
];

function applyAccessibility(prefs: AccessibilityPrefs) {
  const root = document.documentElement;
  root.dataset.a11yLarge = prefs.largeText ? '1' : '0';
  root.dataset.a11yContrast = prefs.highContrast ? '1' : '0';
  root.dataset.a11yReduce = prefs.reduceMotion ? '1' : '0';
  root.dataset.a11yLinks = prefs.underlineLinks ? '1' : '0';
}

export function ClientSettingsPage() {
  const { user } = useAuth();
  const [theme, setTheme] = useState<ThemeChoice>(() => getStoredTheme());
  const [notifs, setNotifs] = useState(() => readNotifs());
  const [info, setInfo] = useState('');
  const [error, setError] = useState('');

  const [a11y, setA11y] = useState<AccessibilityPrefs>({
    largeText: false,
    highContrast: false,
    reduceMotion: false,
    underlineLinks: false,
    ...(user?.accessibility ?? {}),
  });
  const [a11ySaving, setA11ySaving] = useState(false);

  useEffect(() => {
    applyAccessibility(a11y);
  }, [a11y]);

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

  const saveAccessibility = async () => {
    setA11ySaving(true);
    setError('');
    setInfo('');
    try {
      await usersApi.updateMe({ accessibility: a11y });
      applyAccessibility(a11y);
      setInfo('Paramètres d’accessibilité enregistrés sur votre compte.');
    } catch (err) {
      setError(errorMessage(err, 'L’enregistrement des paramètres d’accessibilité a échoué.'));
    } finally {
      setA11ySaving(false);
    }
  };

  return (
    <>
      <CPageHead
        title="Paramètres"
        subtitle="Accessibilité, notifications et apparence de votre espace client."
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

          <CPanel title="Accessibilité" subtitle="Adaptez l’affichage à vos besoins." action={<Accessibility size={17} />}>
            {A11Y_LABELS.map((item) => (
              <label
                key={item.key}
                style={{ display: 'flex', alignItems: 'flex-start', gap: 10, padding: '10px 0', borderBottom: '1px solid var(--cp-line)', cursor: 'pointer' }}
              >
                <input
                  type="checkbox"
                  checked={Boolean(a11y[item.key])}
                  onChange={() => setA11y((prev) => ({ ...prev, [item.key]: !prev[item.key] }))}
                  style={{ marginTop: 3 }}
                />
                <span>
                  <strong style={{ display: 'block', fontSize: 12.9 }}>{item.label}</strong>
                  <small className="cp-hint">{item.hint}</small>
                </span>
              </label>
            ))}
            <div className="cp-row" style={{ marginTop: 14 }}>
              <button
                type="button"
                className="cp-btn cp-btn--primary"
                disabled={a11ySaving}
                onClick={() => void saveAccessibility()}
              >
                <Save size={15} /> {a11ySaving ? 'Enregistrement…' : 'Enregistrer'}
              </button>
              <span className="cp-hint">Vos réglages sont conservés sur votre compte.</span>
            </div>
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
        </div>
      </div>
    </>
  );
}
