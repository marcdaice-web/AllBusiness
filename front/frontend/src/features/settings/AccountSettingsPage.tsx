// Paramètres du compte — coordonnées, apparence, confort d'affichage et
// accessibilité. Le changement de mot de passe et les informations personnelles
// (nom, prénom) sont désormais dans la page Profil.
// Les modifications sont préparées en local puis validées par « Enregistrer » ;
// « Annuler » rétablit l'état enregistré (y compris l'aperçu du thème).
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, Eye, EyeOff, KeyRound, RotateCcw, ShieldCheck, Trash2 } from 'lucide-react';
import { ApiError } from '../../api/client';
import { settingsApi, usersApi, trackingApi, type TrackingConfig, type TrackingMessage, type TrackingOverview } from '../../api/endpoints';
import { useAuth } from '../../auth/AuthContext';
import { AgentSettingsPage } from '../agent-centre-appel/AgentSettingsPage';
import '../client-particulier/client-particulier.css';
import { Alert, Button, Input, PageHeader, Select } from '../../components/ui';
import { PasswordChangeDialog } from '../../components/PasswordChangeDialog';
import { useAutoDismiss } from '../../common/hooks/useAutoDismiss';
import { formatDateTime } from '../../common/format';
import '../admin/admin-space.css';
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

const THEME_OPTIONS: { value: ThemeChoice; label: string; hint: string }[] = [
  { value: 'light', label: 'Clair', hint: 'Interface claire en toutes circonstances' },
  { value: 'dark', label: 'Sombre', hint: 'Interface sombre, confort de lecture' },
  { value: 'system', label: 'Système', hint: 'Suit le réglage de votre appareil' },
];

const DENSITY_OPTIONS: { value: Density; label: string }[] = [
  { value: 'compact', label: 'Compacte' },
  { value: 'comfortable', label: 'Confortable' },
  { value: 'spacious', label: 'Aérée' },
];

function normalizePhone(raw: string): string {
  return raw.replace(/[\s().-]/g, '');
}

export function AccountSettingsPage() {
  const { user, roles, refresh } = useAuth();
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [logoBusy, setLogoBusy] = useState(false);

  // Suivi réel des connexions (administrateur) : configuration, statistiques,
  // messages manuels et automatiques aux comptes inactifs.
  const [trackingConfig, setTrackingConfig] = useState<TrackingConfig | null>(null);
  const [trackingPeriod, setTrackingPeriod] = useState<14 | 30>(14);
  const [trackingTypeFilter, setTrackingTypeFilter] = useState('');
  const [trackingStatusFilter, setTrackingStatusFilter] = useState('all');
  const [trackingOverview, setTrackingOverview] = useState<TrackingOverview | null>(null);
  const [trackingMessages, setTrackingMessages] = useState<TrackingMessage[]>([]);
  const [trackingBusy, setTrackingBusy] = useState(false);
  const [selectedRecipients, setSelectedRecipients] = useState<string[]>([]);
  const [manualMessage, setManualMessage] = useState('');
  const [trackingError, setTrackingError] = useState('');
  const [trackingInfo, setTrackingInfo] = useState('');

  useAutoDismiss(trackingInfo, setTrackingInfo);

  useEffect(() => {
    if (!roles.includes('admin')) return;
    let active = true;
    settingsApi.logoUrl().then((u) => { if (active) setLogoUrl(u); }).catch(() => { if (active) setLogoUrl(null); });
    return () => { active = false; };
  }, [roles]);

  const loadTracking = useCallback(async () => {
    if (!roles.includes('admin')) return;
    try {
      const [config, overview, messages] = await Promise.all([
        trackingApi.config(),
        trackingApi.overview(trackingPeriod),
        trackingApi.messages(),
      ]);
      setTrackingConfig(config);
      setTrackingOverview(overview);
      setTrackingMessages(messages);
    } catch (err) {
      setTrackingError(err instanceof ApiError ? err.message : 'Suivi momentanément indisponible.');
    }
  }, [roles, trackingPeriod]);

  useEffect(() => { void loadTracking(); }, [loadTracking]);

  /* ---------- États enregistrés (référence pour Annuler) ---------- */
  const [savedTheme, setSavedTheme] = useState<ThemeChoice>(() => getStoredTheme());
  const [savedPrefs, setSavedPrefs] = useState<DisplayPreferences>(() => getDisplayPreferences());

  /* ---------- Brouillon ---------- */
  const [emailValue, setEmailValue] = useState('');
  const [phoneValue, setPhoneValue] = useState('');
  const [theme, setTheme] = useState<ThemeChoice>(() => getStoredTheme());
  const [prefs, setPrefs] = useState<DisplayPreferences>(() => getDisplayPreferences());

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [deletePwd, setDeletePwd] = useState('');
  const [showDeletePwd, setShowDeletePwd] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  useAutoDismiss(info, setInfo);

  useEffect(() => {
    setEmailValue(user?.email ?? '');
    setPhoneValue(user?.phone ?? '');
  }, [user?.email, user?.phone]);

  const dirty = useMemo(() => {
    const phoneChanged = normalizePhone(phoneValue) !== normalizePhone(user?.phone ?? '');
    const emailChanged = emailValue.trim().toLowerCase() !== (user?.email ?? '').toLowerCase();
    return (
      phoneChanged ||
      emailChanged ||
      theme !== savedTheme ||
      prefs.density !== savedPrefs.density ||
      prefs.motion !== savedPrefs.motion ||
      prefs.contrast !== savedPrefs.contrast
    );
  }, [emailValue, phoneValue, theme, prefs, savedTheme, savedPrefs, user?.email, user?.phone]);

  /* Aperçu immédiat : le thème et le confort s'appliquent dès la sélection. */
  const pickTheme = (choice: ThemeChoice) => {
    setTheme(choice);
    storeTheme(choice);
  };

  const patchPrefs = (patch: Partial<DisplayPreferences>) => {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    applyDisplayPreferences(next);
  };

  const cancel = () => {
    setError('');
    setInfo('');
    setEmailValue(user?.email ?? '');
    setPhoneValue(user?.phone ?? '');
    setTheme(savedTheme);
    storeTheme(savedTheme);
    setPrefs(savedPrefs);
    applyDisplayPreferences(savedPrefs);
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setInfo('');
    const email = emailValue.trim();
    const phone = normalizePhone(phoneValue);
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError('Adresse e-mail invalide.');
      return;
    }
    if (phone && !/^\+?[0-9]{8,15}$/.test(phone)) {
      setError('Numéro invalide : 8 à 15 chiffres, format international.');
      return;
    }
    const emailChanged = email !== '' && email.toLowerCase() !== (user?.email ?? '').toLowerCase();
    const phoneChanged = phone !== '' && phone !== normalizePhone(user?.phone ?? '');
    setSaving(true);
    try {
      await usersApi.updateMe({
        ...(emailChanged ? { email } : {}),
        ...(phoneChanged ? { phone } : {}),
        theme,
      });
      storeTheme(theme);
      storeDisplayPreferences(prefs);
      setSavedTheme(theme);
      setSavedPrefs(prefs);
      await refresh();
      setInfo('Paramètres enregistrés.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Enregistrement impossible.');
    } finally {
      setSaving(false);
    }
  };

  // L'administrateur principal dispose de paramètres dédiés : apparence,
  // confort d'affichage et sécurité. Aucune coordonnée (déjà dans le profil) et
  // aucun bouton « Annuler » : chaque réglage s'applique immédiatement.
  if (roles.includes('admin')) {
    return (
      <div className="adm-page">
        <PageHeader
          title="Paramètres de l’administrateur"
          subtitle="Apparence et confort d’affichage de votre accès."
        />

        {info ? <Alert kind="success">{info}</Alert> : null}
        {error ? <Alert kind="error">{error}</Alert> : null}

        <div className="admin-settings-grid">
          <section className="card">
            <h2>Apparence</h2>
            <p className="card-note">Le choix s’applique immédiatement à toutes les interfaces.</p>
            <div className="theme-picker">
              {THEME_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  className={`theme-option${theme === opt.value ? ' theme-option--active' : ''}`}
                  onClick={() => { pickTheme(opt.value); setSavedTheme(opt.value); }}
                  aria-pressed={theme === opt.value}
                >
                  <strong>{opt.label}</strong>
                  <small>{opt.hint}</small>
                </button>
              ))}
            </div>
          </section>

          <section className="card">
            <h2>Confort d’affichage</h2>
            <p className="card-note">Ajustez la densité des tableaux, cartes et listes.</p>
            <div className="settings-pref-row" style={{ borderBottom: 'none' }}>
              <div className="settings-pref-row__text">
                <strong>Densité des informations</strong>
                <small>{DENSITY_OPTIONS.find((d) => d.value === prefs.density)?.label}</small>
              </div>
              <div className="settings-segmented" role="group" aria-label="Densité d’affichage">
                {DENSITY_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    className={prefs.density === opt.value ? 'is-active' : undefined}
                    onClick={() => {
                      patchPrefs({ density: opt.value });
                      setSavedPrefs({ ...prefs, density: opt.value });
                      storeDisplayPreferences({ ...prefs, density: opt.value });
                    }}
                    aria-pressed={prefs.density === opt.value}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="settings-preferences">
              <div className="settings-pref-row">
                <div className="settings-pref-row__text">
                  <strong>Réduire les animations</strong>
                  <small>Supprime les transitions et mouvements de l’interface.</small>
                </div>
                <button
                  type="button"
                  className="settings-switch"
                  role="switch"
                  aria-checked={prefs.motion === 'reduced'}
                  aria-label="Réduire les animations"
                  onClick={() => {
                    const next = { ...prefs, motion: (prefs.motion === 'reduced' ? 'full' : 'reduced') as MotionChoice };
                    setPrefs(next);
                    storeDisplayPreferences(next);
                    setInfo('Préférence d’animation enregistrée.');
                  }}
                />
              </div>
              <div className="settings-pref-row">
                <div className="settings-pref-row__text">
                  <strong>Contraste renforcé</strong>
                  <small>Textes et contours plus marqués pour une meilleure lecture.</small>
                </div>
                <button
                  type="button"
                  className="settings-switch"
                  role="switch"
                  aria-checked={prefs.contrast === 'high'}
                  aria-label="Contraste renforcé"
                  onClick={() => {
                    const next = { ...prefs, contrast: (prefs.contrast === 'high' ? 'normal' : 'high') as ContrastChoice };
                    setPrefs(next);
                    storeDisplayPreferences(next);
                    setInfo('Contraste enregistré.');
                  }}
                />
              </div>
            </div>
          </section>

        </div>

        <div className="admin-settings-grid" style={{ marginTop: 14 }}>
          <section className="card">
            <h2>Logo de l’entreprise</h2>
            <p className="card-note">Affiché dans la barre latérale à gauche de « All Business » pour tous les utilisateurs.</p>
            {logoUrl ? (
              <img src={logoUrl} alt="Logo" style={{ width: 64, height: 64, objectFit: 'contain', background: '#fff', borderRadius: 8, padding: 4, marginBottom: 10 }} />
            ) : (
              <p className="adm-note">Aucun logo importé.</p>
            )}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <label className="btn btn--secondary" style={{ cursor: 'pointer' }}>
                {logoBusy ? 'Importation…' : (logoUrl ? 'Modifier le logo' : 'Importer un logo')}
                <input
                  type="file"
                  accept="image/*"
                  style={{ display: 'none' }}
                  disabled={logoBusy}
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    setLogoBusy(true);
                    try {
                      await settingsApi.uploadLogo(file);
                      const u = await settingsApi.logoUrl();
                      setLogoUrl(u);
                      setInfo('Logo importé avec succès.');
                    } catch (err) {
                      setError(err instanceof ApiError ? err.message : 'Import du logo impossible.');
                    } finally {
                      setLogoBusy(false);
                      e.target.value = '';
                    }
                  }}
                />
              </label>
              {logoUrl ? (
                <Button
                  variant="danger"
                  disabled={logoBusy}
                  onClick={async () => {
                    setLogoBusy(true);
                    try {
                      await settingsApi.removeLogo();
                      setLogoUrl(null);
                      setInfo('Logo supprimé.');
                    } catch (err) {
                      setError(err instanceof ApiError ? err.message : 'Suppression du logo impossible.');
                    } finally {
                      setLogoBusy(false);
                    }
                  }}
                >
                  Supprimer le logo
                </Button>
              ) : null}
            </div>
          </section>
        </div>

        {/* Suivi — écart raisonnable avec le bloc logo, rubrique indépendante. */}
        <section className="card" style={{ marginTop: 18 }}>
          <h2>Suivi</h2>
          <p className="card-note">
            Utilisation réelle de la plateforme : connexions enregistrées, périodes d’inactivité et messages
            aux utilisateurs concernés. Aucune donnée simulée.
          </p>
          {trackingError ? <Alert kind="error">{trackingError}</Alert> : null}
          {trackingInfo ? <Alert kind="success">{trackingInfo}</Alert> : null}

          {trackingConfig ? (
            <div style={{ display: 'grid', gap: 12 }}>
              <div className="create-grid">
                <div className="field">
                  <label htmlFor="tracking-days">Délai d’inactivité (jours)</label>
                  <input
                    id="tracking-days"
                    type="number"
                    min={1}
                    max={365}
                    value={trackingConfig.inactivityDays}
                    onChange={(e) => setTrackingConfig({ ...trackingConfig, inactivityDays: Number(e.target.value) })}
                  />
                </div>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, alignSelf: 'end', paddingBottom: 10 }}>
                  <input
                    type="checkbox"
                    checked={trackingConfig.autoEnabled}
                    onChange={(e) => setTrackingConfig({ ...trackingConfig, autoEnabled: e.target.checked })}
                  />
                  Envoyer automatiquement un message aux inactifs
                </label>
              </div>
              <div className="field">
                <label htmlFor="tracking-message">Contenu du message automatique</label>
                <textarea
                  id="tracking-message"
                  rows={3}
                  value={trackingConfig.autoMessage}
                  onChange={(e) => setTrackingConfig({ ...trackingConfig, autoMessage: e.target.value })}
                />
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <Button
                  onClick={async () => {
                    setTrackingBusy(true);
                    setTrackingError('');
                    try {
                      await trackingApi.saveConfig(trackingConfig);
                      setTrackingInfo('Configuration du suivi enregistrée.');
                      await loadTracking();
                    } catch (err) {
                      setTrackingError(err instanceof ApiError ? err.message : 'Enregistrement impossible.');
                    } finally {
                      setTrackingBusy(false);
                    }
                  }}
                  disabled={trackingBusy || trackingConfig.autoMessage.trim().length < 10}
                >
                  Enregistrer la configuration
                </Button>
                <Button
                  variant="secondary"
                  disabled={trackingBusy || !trackingConfig.autoEnabled}
                  onClick={async () => {
                    setTrackingBusy(true);
                    setTrackingError('');
                    try {
                      const res = await trackingApi.sendAuto();
                      setTrackingInfo(`Message automatique envoyé à ${res.sent} utilisateur(s).`);
                      await loadTracking();
                    } catch (err) {
                      setTrackingError(err instanceof ApiError ? err.message : 'Envoi impossible.');
                    } finally {
                      setTrackingBusy(false);
                    }
                  }}
                >
                  Envoyer maintenant aux inactifs
                </Button>
              </div>

              <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 4 }}>
                <strong>Période :</strong>
                {[14, 30].map((p) => (
                  <Button
                    key={p}
                    variant={trackingPeriod === p ? 'primary' : 'secondary'}
                    className="btn--sm"
                    onClick={() => setTrackingPeriod(p as 14 | 30)}
                  >
                    {p === 14 ? 'Deux dernières semaines' : 'Dernier mois'}
                  </Button>
                ))}
              </div>

              {trackingOverview ? (
                <>
                  <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'center', marginBottom: 8 }}>
                    <svg viewBox="0 0 42 42" width="110" height="110" role="img" aria-label="Répartition actifs / inactifs">
                      <circle cx="21" cy="21" r="15.915" fill="transparent" stroke="var(--c-surface-muted, #e5e7eb)" strokeWidth="6" />
                      <circle
                        cx="21" cy="21" r="15.915" fill="transparent" stroke="#2563eb" strokeWidth="6"
                        strokeDasharray={`${Math.max(0, Math.min(100, (trackingOverview.summary.active14 / Math.max(1, trackingOverview.summary.total)) * 100))} ${100 - Math.max(0, Math.min(100, (trackingOverview.summary.active14 / Math.max(1, trackingOverview.summary.total)) * 100))}`}
                        strokeDashoffset="25"
                      />
                    </svg>
                    <div style={{ display: 'grid', gap: 4, fontSize: 13 }}>
                      <div><span style={{ display: 'inline-block', width: 10, height: 10, background: '#2563eb', marginRight: 6 }} />Actifs (14 j) : <strong>{trackingOverview.summary.active14}</strong></div>
                      <div><span style={{ display: 'inline-block', width: 10, height: 10, background: 'var(--c-surface-muted, #e5e7eb)', marginRight: 6 }} />Inactifs : <strong>{trackingOverview.summary.inactive}</strong></div>
                      <div>Total : <strong>{trackingOverview.summary.total}</strong></div>
                    </div>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8 }}>
                    <div className="card" style={{ padding: 10 }}><small>Comptes suivis</small><div><strong>{trackingOverview.summary.total}</strong></div></div>
                    <div className="card" style={{ padding: 10 }}><small>Connectés (14 j)</small><div><strong>{trackingOverview.summary.active14}</strong></div></div>
                    <div className="card" style={{ padding: 10 }}><small>Connectés (30 j)</small><div><strong>{trackingOverview.summary.active30}</strong></div></div>
                    <div className="card" style={{ padding: 10 }}><small>Inactifs ({trackingOverview.config.inactivityDays} j)</small><div><strong>{trackingOverview.summary.inactive}</strong></div></div>
                  </div>

                  <div>
                    <h3 style={{ marginBottom: 6 }}>Utilisateurs inactifs</h3>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
                      <Select label="Type" value={trackingTypeFilter} onChange={setTrackingTypeFilter} options={[
                        { value: 'individual', label: 'Client particulier' },
                        { value: 'company', label: 'Client entreprise' },
                        { value: 'vendeur', label: 'Vendeur' },
                        { value: 'provider', label: 'Prestataire' },
                      ]} allowEmpty emptyLabel="Tous les types" />
                      <Select label="Statut" value={trackingStatusFilter} onChange={setTrackingStatusFilter} options={[
                        { value: 'active', label: 'Actif' },
                        { value: 'inactive', label: 'Inactif' },
                      ]} allowEmpty emptyLabel="Tous les statuts" />
                    </div>
                    {trackingOverview.inactiveUsers.length === 0 ? (
                      <p className="card-note">Aucun utilisateur au-delà du délai d’inactivité configuré.</p>
                    ) : (
                      <div style={{ maxHeight: 240, overflow: 'auto', border: '1px solid var(--line)', borderRadius: 8 }}>
                        <table className="table" style={{ width: '100%', fontSize: 13 }}>
                          <thead>
                            <tr>
                              <th></th>
                              <th>Utilisateur</th>
                              <th>Type</th>
                              <th>Dernière connexion</th>
                              <th>Inactivité</th>
                            </tr>
                          </thead>
                          <tbody>
                            {trackingOverview.inactiveUsers
                              .filter((u) => (!trackingTypeFilter || u.accountType === trackingTypeFilter) && (trackingStatusFilter === 'all' || trackingStatusFilter === '' || trackingStatusFilter === 'inactive'))
                              .map((u) => (
                              <tr key={u.publicId}>
                                <td>
                                  <input
                                    type="checkbox"
                                    checked={selectedRecipients.includes(u.publicId)}
                                    onChange={(e) =>
                                      setSelectedRecipients((prev) =>
                                        e.target.checked ? [...prev, u.publicId] : prev.filter((x) => x !== u.publicId),
                                      )
                                    }
                                    aria-label={`Sélectionner ${u.name}`}
                                  />
                                </td>
                                <td>{u.name}<br /><small>{u.email || u.phone || '—'}</small></td>
                                <td>{u.accountTypeLabel}</td>
                                <td>{u.lastLogin ? formatDateTime(u.lastLogin) : 'Jamais'}</td>
                                <td>{u.daysSinceLogin === null ? '—' : `${u.daysSinceLogin} j`}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                    <div className="field" style={{ marginTop: 8 }}>
                      <label htmlFor="tracking-manual">Message manuel (facultatif — le message automatique est utilisé s’il est vide)</label>
                      <textarea
                        id="tracking-manual"
                        rows={2}
                        value={manualMessage}
                        onChange={(e) => setManualMessage(e.target.value)}
                        placeholder={trackingConfig.autoMessage}
                      />
                    </div>
                    <Button
                      disabled={trackingBusy || selectedRecipients.length === 0}
                      onClick={async () => {
                        setTrackingBusy(true);
                        setTrackingError('');
                        try {
                          const res = await trackingApi.sendManual(selectedRecipients, manualMessage.trim() || undefined);
                          setTrackingInfo(`Message envoyé à ${res.sent} utilisateur(s).`);
                          setSelectedRecipients([]);
                          setManualMessage('');
                          await loadTracking();
                        } catch (err) {
                          setTrackingError(err instanceof ApiError ? err.message : 'Envoi impossible.');
                        } finally {
                          setTrackingBusy(false);
                        }
                      }}
                    >
                      Envoyer le message aux {selectedRecipients.length} sélectionné(s)
                    </Button>
                  </div>

                  <div>
                    <h3 style={{ marginBottom: 6 }}>Connectés sur la période ({trackingOverview.period} jours)</h3>
                    {trackingOverview.users.length === 0 ? (
                      <p className="card-note">Aucune connexion enregistrée sur la période.</p>
                    ) : (
                      <ul className="plain-list" style={{ maxHeight: 200, overflow: 'auto' }}>
                        {trackingOverview.users
                          .filter((u) => !trackingTypeFilter || u.accountType === trackingTypeFilter)
                          .map((u) => (
                          <li key={u.publicId}>
                            <strong>{u.name}</strong>
                            <small>{u.accountTypeLabel} · {u.logins14} connexion(s) sur 14 j · dernière : {u.lastLogin ? formatDateTime(u.lastLogin) : '—'}</small>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </>
              ) : null}

              <div>
                <h3 style={{ marginBottom: 6 }}>Messages déjà envoyés</h3>
                {trackingMessages.length === 0 ? (
                  <p className="card-note">Aucun message d’inactivité envoyé.</p>
                ) : (
                  <ul className="plain-list" style={{ maxHeight: 200, overflow: 'auto' }}>
                    {trackingMessages.map((m) => (
                      <li key={m.id}>
                        <strong>{m.recipient.name}</strong>
                        <small>{formatDateTime(m.sentAt || m.createdAt)} — {m.body}</small>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          ) : null}
        </section>

        <PasswordChangeDialog open={passwordOpen} onClose={() => setPasswordOpen(false)} />
      </div>
    );
  }

  // Le prestataire utilise la même page de paramètres que le responsable des
  // opérations. Le conteneur `cp-app` rétablit les variables et les blocs
  // visuels (cp-card, cp-btn…) qui ne sont définis que dans cet espace.
  if (user?.accountType === 'provider') {
    return (
      <div className="cp-app provider-settings-embed">
        <AgentSettingsPage />
      </div>
    );
  }

  return (
    <>
      <PageHeader
        title="Paramètres du compte"
        subtitle="Coordonnées, apparence et confort d'affichage — propres à votre compte."
      />

      {info ? <Alert kind="success">{info}</Alert> : null}
      {error ? <Alert kind="error">{error}</Alert> : null}

      <form onSubmit={save}>
        <div
          style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.15fr) minmax(0, 1fr)', gap: 18, alignItems: 'start' }}
          className="account-settings-grid"
        >
          {/* Colonne gauche : coordonnées */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <section className="card">
              <h2>Adresse e-mail</h2>
              <p className="card-note">
                Adresse actuelle : <strong>{user?.email ?? '— non renseignée —'}</strong>
                {user?.email ? (user.emailVerified ? ' — vérifiée' : ' — non vérifiée') : ''}
              </p>
              <div style={{ maxWidth: 360 }}>
                <Input
                  label="Adresse e-mail"
                  type="email"
                  value={emailValue}
                  onChange={setEmailValue}
                  placeholder="adresse@exemple.com"
                />
              </div>
              <p className="card-note">Toute nouvelle adresse devra être vérifiée avant utilisation.</p>
            </section>

            <section className="card">
              <h2>Téléphone</h2>
              <p className="card-note">Numéro actuel : <strong>{user?.phone ?? '— non renseigné —'}</strong></p>
              <div style={{ maxWidth: 300 }}>
                <Input
                  label="Numéro de téléphone"
                  value={phoneValue}
                  onChange={setPhoneValue}
                  placeholder="+242 06 000 00 00"
                />
              </div>
            </section>
          </div>

          {/* Colonne droite : apparence et confort */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <section className="card">
              <h2>Apparence</h2>
              <p className="card-note">Le choix s'applique immédiatement à toutes les interfaces.</p>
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
              <h2>Confort d'affichage</h2>
              <p className="card-note">Ajustez la densité des tableaux, cartes et listes.</p>
              <div className="settings-pref-row" style={{ borderBottom: 'none' }}>
                <div className="settings-pref-row__text">
                  <strong>Densité des informations</strong>
                  <small>{DENSITY_OPTIONS.find((d) => d.value === prefs.density)?.label}</small>
                </div>
                <div className="settings-segmented" role="group" aria-label="Densité d'affichage">
                  {DENSITY_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      className={prefs.density === opt.value ? 'is-active' : undefined}
                      onClick={() => patchPrefs({ density: opt.value })}
                      aria-pressed={prefs.density === opt.value}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </section>

            <section className="card">
              <h2>Accessibilité</h2>
              <p className="card-note">Confort visuel et lisibilité renforcée.</p>
              <div className="settings-preferences">
                <div className="settings-pref-row">
                  <div className="settings-pref-row__text">
                    <strong>Réduire les animations</strong>
                    <small>Supprime les transitions et mouvements de l'interface.</small>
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
                <div className="settings-pref-row">
                  <div className="settings-pref-row__text">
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
        </div>

        <div className="settings-actions" style={{ marginTop: 18 }}>
          <Button type="button" variant="secondary" onClick={cancel} disabled={saving || !dirty}>
            <RotateCcw size={15} /> Annuler
          </Button>
          <span className="settings-actions__note">
            {dirty ? 'Modifications non enregistrées.' : 'Aucune modification en attente.'}
          </span>
          <Button type="submit" disabled={saving || !dirty}>
            <Check size={15} /> {saving ? 'Enregistrement...' : 'Enregistrer'}
          </Button>
        </div>
      </form>

      <section className="card" style={{ marginTop: 18, borderColor: '#ef4444' }}>
        <h2>Supprimer mon compte</h2>
        <p className="card-note">
          Cette action est définitive : votre compte et toutes vos informations seront supprimés et vous perdrez l’accès à la plateforme.
        </p>
        {deleteError ? <Alert kind="error">{deleteError}</Alert> : null}
        <div className="field">
          <label htmlFor="delete-account-password">Mot de passe *</label>
          <div className="pw-input-row">
            <input
              id="delete-account-password"
              type={showDeletePwd ? 'text' : 'password'}
              value={deletePwd}
              autoComplete="current-password"
              onChange={(e) => setDeletePwd(e.target.value)}
            />
            <button
              type="button"
              className="pw-visibility"
              title={showDeletePwd ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
              aria-label={showDeletePwd ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
              onClick={() => setShowDeletePwd((v) => !v)}
            >
              {showDeletePwd ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
          <Button
            variant="danger"
            disabled={deleteBusy || !deletePwd}
            onClick={async () => {
              if (!window.confirm('Confirmer la suppression définitive de votre compte ?')) return;
              setDeleteBusy(true);
              setDeleteError('');
              try {
                await usersApi.deleteMe(deletePwd);
                window.location.href = '/login';
              } catch (err) {
                setDeleteError(err instanceof ApiError ? err.message : 'Suppression impossible.');
              } finally {
                setDeleteBusy(false);
              }
            }}
          >
            <Trash2 size={15} /> {deleteBusy ? 'Suppression…' : 'Supprimer mon compte'}
          </Button>
        </div>
      </section>
    </>
  );
}
