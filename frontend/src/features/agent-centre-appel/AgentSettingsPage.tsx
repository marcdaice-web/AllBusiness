// Paramètres de l'agent du centre d'appels — uniquement le confort de travail.
// Les coordonnées (adresse, téléphone) se gèrent dans le profil ; cette page ne
// conserve que le confort d'affichage, l'accessibilité et l'apparence, avec un
// seul bouton « Enregistrer » en bas.
import { useMemo, useState } from 'react';
import { Check } from 'lucide-react';
import { ApiError } from '../../api/client';
import { usersApi } from '../../api/endpoints';
import { useAuth } from '../../auth/AuthContext';
import {
  applyDisplayPreferences,
  getDisplayPreferences,
  storeDisplayPreferences,
  type ContrastChoice,
  type Density,
  type DisplayPreferences,
  type MotionChoice,
} from '../../styles/preferences';
import { getStoredTheme, storeTheme, type ThemeChoice } from '../../styles/theme';
import { AgentPageHead } from './agent-ui';
import './agent-centre-appel.css';

const THEME_OPTIONS: { value: ThemeChoice; label: string; hint: string }[] = [
  { value: 'light', label: 'Clair', hint: 'Interface claire en toutes circonstances' },
  { value: 'dark', label: 'Sombre', hint: 'Interface sombre, confort de lecture' },
  { value: 'system', label: 'Système', hint: 'Suit le réglage de votre appareil' },
];

const DENSITY_OPTIONS: { value: Density; label: string; hint: string }[] = [
  { value: 'compact', label: 'Compacte', hint: 'Plus de lignes visibles' },
  { value: 'comfortable', label: 'Confortable', hint: 'Équilibre lecture et densité' },
  { value: 'spacious', label: 'Aérée', hint: 'Respirations maximales' },
];

export function AgentSettingsPage() {
  const { user } = useAuth();

  const [savedTheme, setSavedTheme] = useState<ThemeChoice>(() => getStoredTheme());
  const [savedPrefs, setSavedPrefs] = useState<DisplayPreferences>(() => getDisplayPreferences());
  const [theme, setTheme] = useState<ThemeChoice>(() => getStoredTheme());
  const [prefs, setPrefs] = useState<DisplayPreferences>(() => getDisplayPreferences());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  const dirty = useMemo(
    () =>
      theme !== savedTheme ||
      prefs.density !== savedPrefs.density ||
      prefs.motion !== savedPrefs.motion ||
      prefs.contrast !== savedPrefs.contrast,
    [theme, savedTheme, prefs, savedPrefs],
  );

  // Aperçu immédiat : les modes se voient avant l'enregistrement.
  const pickTheme = (choice: ThemeChoice) => {
    setTheme(choice);
    storeTheme(choice);
  };

  const patchPrefs = (patch: Partial<DisplayPreferences>) => {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    applyDisplayPreferences(next);
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setInfo('');
    setSaving(true);
    try {
      storeTheme(theme);
      storeDisplayPreferences(prefs);
      setSavedTheme(theme);
      setSavedPrefs(prefs);
      // Le thème accompagne le compte pour le retrouver sur tout appareil.
      await usersApi.updateMe({ theme });
      setInfo('Paramètres enregistrés.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Enregistrement impossible.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <AgentPageHead
        title="Paramètres"
        subtitle="Confort d’affichage, accessibilité et apparence de votre poste."
      />

      {info ? <div className="cp-alert cp-alert--success">{info}</div> : null}
      {error ? <div className="cp-alert cp-alert--error">{error}</div> : null}

      <form onSubmit={save} className="agent-settings">
        <div className="agent-settings__grid">
          <div className="agent-settings__col">
            <section className="cp-card">
              <div className="cp-card__head">
                <div>
                  <h2>Confort d’affichage</h2>
                  <p>Ajustez la densité des tableaux, cartes et listes.</p>
                </div>
              </div>
              <div className="cp-card__body">
                <div className="agent-settings__density" role="group" aria-label="Densité d’affichage">
                  {DENSITY_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      className={`agent-settings__density-option${prefs.density === opt.value ? ' is-active' : ''}`}
                      onClick={() => patchPrefs({ density: opt.value })}
                      aria-pressed={prefs.density === opt.value}
                    >
                      <strong>{opt.label}</strong>
                      <small>{opt.hint}</small>
                    </button>
                  ))}
                </div>
                <div className="agent-settings__preview" aria-hidden="true">
                  <div className="agent-settings__preview-head">
                    <span />
                    <span />
                    <span />
                  </div>
                  <div className="agent-settings__preview-row is-strong" />
                  <div className="agent-settings__preview-row" />
                  <div className="agent-settings__preview-row" />
                  <div className="agent-settings__preview-row" />
                </div>
                <p className="cp-hint agent-settings__hint">
                  L’aperçu ci-dessus suit immédiatement le mode choisi, en thème clair comme en thème sombre.
                </p>
              </div>
            </section>

            <section className="cp-card">
              <div className="cp-card__head">
                <div>
                  <h2>Accessibilité</h2>
                  <p>Confort visuel et lisibilité renforcée.</p>
                </div>
              </div>
              <div className="cp-card__body">
                <div className="agent-settings__row">
                  <div className="agent-settings__row-text">
                    <strong>Réduire les animations</strong>
                    <small>Supprime les transitions et mouvements de l’interface.</small>
                  </div>
                  <button
                    type="button"
                    className="settings-switch"
                    role="switch"
                    aria-checked={prefs.motion === 'reduced'}
                    aria-label="Réduire les animations"
                    onClick={() => patchPrefs({ motion: (prefs.motion === 'reduced' ? 'full' : 'reduced') as MotionChoice })}
                  />
                </div>
                <div className="agent-settings__row">
                  <div className="agent-settings__row-text">
                    <strong>Contraste renforcé</strong>
                    <small>Textes et contours plus marqués pour une meilleure lecture.</small>
                  </div>
                  <button
                    type="button"
                    className="settings-switch"
                    role="switch"
                    aria-checked={prefs.contrast === 'high'}
                    aria-label="Contraste renforcé"
                    onClick={() => patchPrefs({ contrast: (prefs.contrast === 'high' ? 'normal' : 'high') as ContrastChoice })}
                  />
                </div>
              </div>
            </section>

          </div>

          <div className="agent-settings__col">
            <section className="cp-card">
              <div className="cp-card__head">
                <div>
                  <h2>Apparence</h2>
                  <p>Thème de votre espace de travail — appliqué immédiatement.</p>
                </div>
              </div>
              <div className="cp-card__body">
                <div className="agent-settings__themes">
                  {THEME_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      className={`agent-settings__theme${theme === opt.value ? ' is-active' : ''}`}
                      onClick={() => pickTheme(opt.value)}
                      aria-pressed={theme === opt.value}
                    >
                      <span className={`agent-settings__theme-swatch is-${opt.value}`} aria-hidden="true" />
                      <span>
                        <strong>{opt.label}</strong>
                        <small>{opt.hint}</small>
                      </span>
                      {theme === opt.value ? <Check size={15} /> : null}
                    </button>
                  ))}
                </div>
                <p className="cp-hint agent-settings__hint">
                  Le thème est conservé sur votre compte{user?.email ? ` (${user.email})` : ''}.
                </p>
              </div>
            </section>
          </div>
        </div>

        {/* Bouton d'enregistrement placé en bas de page, après la section Apparence. */}
        <div className="agent-settings__save-inline" style={{ marginTop: -96 }}>
          <button type="submit" className="cp-btn cp-btn--primary agent-settings__save-btn" disabled={saving}>
            <Check size={16} /> {saving ? 'Enregistrement…' : 'Enregistrer'}
          </button>
        </div>
      </form>
    </>
  );
}
