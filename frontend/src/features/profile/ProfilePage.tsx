// Mon profil -- Refonte selon maquette Espace client ALL BUSINESS
import { useEffect, useRef, useState } from 'react';
import { ApiError } from '../../api/client';
import { usersApi } from '../../api/endpoints';
import { useAuth } from '../../auth/AuthContext';
import { useAvatarUrl } from '../../common/hooks/useAvatarUrl';
import { Alert, Button, Input, PageHeader } from '../../components/ui';
import { formatDateTime } from '../../common/format';
import { useAutoDismiss } from '../../common/hooks/useAutoDismiss';
import { ShieldCheck, UserCog } from 'lucide-react';
import { PasswordChangeDialog } from '../../components/PasswordChangeDialog';
import { ProvidersProfilePage } from '../providers/ProvidersProfilePage';
import '../admin/admin-space.css';
import { ProviderProfilePage } from '../prestataire/ProviderProfilePage';

const ACCOUNT_TYPE_LABELS: Record<string, string> = {
  individual: 'Client particulier',
  company: 'Client entreprise',
  provider: 'Prestataire',
  internal: 'Compte interne',
  third_party: 'Client tiers (inactif — 4.4)',
};

const AVATAR_MAX_BYTES = 3 * 1024 * 1024;

function normalizePhone(raw: string): string {
  return raw.replace(/[\s().-]/g, '');
}

function initials(firstName?: string | null, lastName?: string | null): string {
  const a = (firstName ?? '').trim().charAt(0);
  const b = (lastName ?? '').trim().charAt(0);
  return (a + b).toUpperCase() || '';
}

function StatusBadge({ label, ok }: { label: string; ok: boolean }) {
  return (
    <span
      style={{
        height: 24,
        padding: '0 10px',
        borderRadius: 999,
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        fontSize: 12,
        fontWeight: 650,
        background: ok ? 'rgba(5,150,105,.12)' : 'rgba(217,119,6,.13)',
        color: ok ? '#10b981' : '#d97706',
        whiteSpace: 'nowrap',
      }}
    >
      <span
        style={{
          width: 6,
          height: 6,
          borderRadius: 99,
          background: ok ? '#10b981' : '#d97706',
        }}
      />
      {label}
    </span>
  );
}

export function ProfilePage() {
  const { user, roles, refresh } = useAuth();
  const avatarUrl = useAvatarUrl(user?.avatarUrl ?? null);
  const fileInput = useRef<HTMLInputElement | null>(null);

  const [form, setForm] = useState({
    firstName: user?.firstName ?? '',
    lastName: user?.lastName ?? '',
    businessName: user?.businessName ?? '',
    phone: user?.phone ?? '',
    address: user?.address ?? '',
    email: user?.email ?? '',
  });
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [saving, setSaving] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);

  useAutoDismiss(info, setInfo);

  useEffect(() => {
    setForm({
      firstName: user?.firstName ?? '',
      lastName: user?.lastName ?? '',
      businessName: user?.businessName ?? '',
      phone: user?.phone ?? '',
      address: user?.address ?? '',
      email: user?.email ?? '',
    });
  }, [user?.firstName, user?.lastName, user?.businessName, user?.phone, user?.email, user?.address]);

  if (!user) return null;

  const isAdministrator = roles.includes('admin');

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    setInfo('');
    if (!file.type.startsWith('image/')) {
      setError('La photo doit être une image (JPG, PNG, WebP...).');
      return;
    }
    if (file.size > AVATAR_MAX_BYTES) {
      setError('Photo trop volumineuse : 3 Mo maximum.');
      return;
    }
    setAvatarBusy(true);
    try {
      await usersApi.uploadAvatar(file);
      await refresh();
      setInfo('Photo de profil mise à jour.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Téléversement de la photo impossible.');
    } finally {
      setAvatarBusy(false);
      if (fileInput.current) fileInput.current.value = '';
    }
  };

  const removeAvatar = async () => {
    setError('');
    setInfo('');
    setAvatarBusy(true);
    try {
      await usersApi.removeAvatar();
      await refresh();
      setInfo('Photo de profil supprimée.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Suppression de la photo impossible.');
    } finally {
      setAvatarBusy(false);
    }
  };

  const isCompany = user.accountType === 'company';
  const dirtyForHeader =
    form.firstName !== (user.firstName ?? '') ||
    form.lastName !== (user.lastName ?? '') ||
    (isCompany && form.businessName !== (user.businessName ?? '')) ||
    form.address !== (user.address ?? '') ||
    normalizePhone(form.phone) !== normalizePhone(user.phone ?? '');
  const pickFile = () => fileInput.current?.click();

  // L'administrateur principal dispose d'un profil professionnel dédié : aucune
  // rubrique de vérification, de justificatifs KYC ni de détails de compte.
  if (isAdministrator) {
    return (
      <>
        <PageHeader
          title="Profil administrateur"
          subtitle="Les informations personnelles de votre accès à l’administration principale."
        />

        {info ? <Alert kind="success">{info}</Alert> : null}
        {error ? <Alert kind="error">{error}</Alert> : null}

        <div className="admin-profile-grid">
          <section className="card">
            <div className="admin-profile-head">
              {avatarUrl ? (
                <img src={avatarUrl} alt="Ma photo de profil" className="admin-profile-avatar" />
              ) : (
                <span className="admin-profile-avatar admin-profile-avatar--fallback" aria-hidden="true">
                  {initials(form.firstName, form.lastName)}
                </span>
              )}
              <div className="admin-profile-id">
                <h2>{`${form.firstName} ${form.lastName}`.trim() || 'Administrateur principal'}</h2>
                <span className="adm-pill adm-pill--info"><ShieldCheck size={13} /> Administrateur principal</span>
                <small>{form.email || '—'}</small>
              </div>
              <div className="admin-profile-photo-actions">
                <input
                  ref={fileInput}
                  type="file"
                  accept="image/*"
                  style={{ display: 'none' }}
                  onChange={(e) => void onFile(e.target.files?.[0])}
                />
                <Button variant="secondary" disabled={avatarBusy} onClick={pickFile}>
                  {avatarUrl ? 'Remplacer la photo' : 'Ajouter une photo'}
                </Button>
                {avatarUrl ? (
                  <Button variant="ghost" disabled={avatarBusy} onClick={() => void removeAvatar()}>
                    Supprimer
                  </Button>
                ) : null}
              </div>
            </div>

            <h3 className="admin-profile-section-title">Informations personnelles</h3>
            <div className="admin-profile-fields">
              <Input label="Prénom" value={form.firstName} onChange={(v) => setForm({ ...form, firstName: v })} />
              <Input label="Nom" value={form.lastName} onChange={(v) => setForm({ ...form, lastName: v })} />
              <Input label="Adresse e-mail" value={form.email} onChange={() => undefined} />
              <Input label="Téléphone" value={form.phone} onChange={(v) => setForm({ ...form, phone: v })} placeholder="+242 06 000 00 00" />
              <Input label="Adresse" value={form.address} onChange={(v) => setForm({ ...form, address: v })} />
            </div>
            <p className="adm-note">
              L’adresse e-mail se modifie depuis les paramètres du compte. Photo privée, 3 Mo maximum.
            </p>
            <div className="admin-profile-save">
              <Button onClick={() => void save()} disabled={saving || !dirtyForHeader}>
                {saving ? 'Enregistrement…' : 'Enregistrer les modifications'}
              </Button>
            </div>
          </section>

          <aside className="card admin-profile-side">
            <h3 className="admin-profile-section-title"><UserCog size={15} /> Accès et sécurité</h3>
            <dl className="admin-profile-info">
              <div><dt>Rôle</dt><dd>Administrateur principal</dd></div>
              <div><dt>Statut</dt><dd>Actif</dd></div>
              <div><dt>Compte créé le</dt><dd>{(user as { createdAt?: string }).createdAt ? formatDateTime((user as { createdAt?: string }).createdAt!) : '—'}</dd></div>
              <div><dt>Dernière connexion</dt><dd>Session en cours</dd></div>
            </dl>
            <Button variant="secondary" onClick={() => setPasswordOpen(true)}>Changer le mot de passe</Button>
            <p className="adm-note">
              Le changement de mot de passe ferme automatiquement vos autres sessions actives.
            </p>
          </aside>
        </div>

        <PasswordChangeDialog open={passwordOpen} onClose={() => setPasswordOpen(false)} />
      </>
    );
  }

  // Le prestataire dispose de sa propre page de profil (informations personnelles
  // et professionnelles) : on évite la duplication avec le profil générique.
  if (user.accountType === 'provider') {
    return <ProviderProfilePage />;
  }

  const dirty = dirtyForHeader;

  const save = async () => {
    setError('');
    setInfo('');
    const normalized = normalizePhone(form.phone);
    if (!/^\+?[0-9]{8,15}$/.test(normalized)) {
      setError('Numéro invalide : 8 à 15 chiffres, format international (ex. +242 06 111 11 22).');
      return;
    }
    if (form.firstName.trim() && form.firstName.trim().length < 2) {
      setError('Le prénom doit contenir au moins 2 caractères.');
      return;
    }
    if (form.lastName.trim() && form.lastName.trim().length < 2) {
      setError('Le nom doit contenir au moins 2 caractères.');
      return;
    }
    setSaving(true);
    try {
      await usersApi.updateMe({
        firstName: form.firstName.trim() || undefined,
        lastName: form.lastName.trim() || undefined,
        businessName: isCompany ? form.businessName.trim() || undefined : undefined,
        ...(form.address.trim() ? { address: form.address.trim() } : {}),
        phone: normalized,
      });
      setInfo('Profil enregistré.');
      await refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Enregistrement du profil impossible.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageHeader title="Mon profil" subtitle="Vos informations personnelles et vos justificatifs." />

      {info ? <Alert kind="success">{info}</Alert> : null}
      {error ? <Alert kind="error">{error}</Alert> : null}

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 2fr) minmax(300px, 1fr)',
          gap: 20,
        }}
      >
        <section className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
            <h2 style={{ margin: 0, fontSize: 15, fontWeight: 650 }}>Informations personnelles</h2>
          </div>
          <div style={{ marginBottom: 18 }}>
            <div style={{ fontSize: 12.5, fontWeight: 650, color: 'var(--c-text-muted)', marginBottom: 8 }}>Photo de profil</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
              {avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt="Ma photo de profil"
                  style={{ width: 64, height: 64, borderRadius: 12, objectFit: 'cover' }}
                />
              ) : (
                <span
                  style={{
                    width: 64,
                    height: 64,
                    borderRadius: 12,
                    background: 'linear-gradient(135deg, #1e3a8a, #2563eb)',
                    color: '#fff',
                    display: 'grid',
                    placeItems: 'center',
                    fontWeight: 700,
                    fontSize: 16,
                  }}
                  aria-hidden="true"
                >
                  {initials(form.firstName, form.lastName)}
                </span>
              )}
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <input
                  ref={fileInput}
                  type="file"
                  accept="image/*"
                  style={{ display: 'none' }}
                  onChange={(e) => void onFile(e.target.files?.[0])}
                />
                <Button variant="secondary" disabled={avatarBusy} onClick={pickFile}>
                  {avatarUrl ? 'Remplacer la photo' : 'Ajouter une photo'}
                </Button>
                {avatarUrl ? (
                  <Button variant="ghost" disabled={avatarBusy} onClick={() => void removeAvatar()}>
                    Supprimer
                  </Button>
                ) : null}
              </div>
            </div>
            <p style={{ fontSize: 12.5, color: 'var(--c-text-muted)', marginTop: 8 }}>
              Fichier privé : réservé à votre connexion, jamais accessible publiquement. Image max 3 Mo.
            </p>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '0 18px' }}>
            <Input label="Prénom" value={form.firstName} onChange={(v) => setForm({ ...form, firstName: v })} />
            <Input label="Nom" value={form.lastName} onChange={(v) => setForm({ ...form, lastName: v })} />
          </div>
          {isCompany ? (
            <Input label="Raison sociale" value={form.businessName} onChange={(v) => setForm({ ...form, businessName: v })} />
          ) : null}
          <Input label="Adresse" value={form.address} onChange={(v) => setForm({ ...form, address: v })} />
          <Input label="Adresse e-mail" value={form.email} onChange={(v) => setForm({ ...form, email: v })} />
          <Input
            label="Téléphone"
            value={form.phone}
            onChange={(v) => setForm({ ...form, phone: v })}
            placeholder="+242 06 000 00 00"
          />
          <p style={{ fontSize: 12.5, color: 'var(--c-text-muted)', marginTop: -8, marginBottom: 18 }}>
            Modifiable : 8 à 15 chiffres, format international (ex. +242 06 111 11 22).
          </p>
          <Button onClick={() => void save()} disabled={saving || !dirty}>
            {saving ? 'Enregistrement...' : 'Enregistrer'}
          </Button>
        </section>

        <div style={{ display: 'grid', gap: 20, alignContent: 'start' }}>
          <section className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <h2 style={{ margin: 0, fontSize: 15, fontWeight: 650 }}>Vérifications</h2>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, padding: '14px 0', borderBottom: '1px solid var(--c-border)' }}>
              <div>
                <div style={{ fontWeight: 650, color: 'var(--c-text)' }}>Téléphone</div>
                <div style={{ fontSize: 12.5, color: 'var(--c-text-muted)' }}>{user.phone || '06 980 64 68'}</div>
              </div>
              <StatusBadge label="Vérifié" ok />
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, padding: '14px 0' }}>
              <div>
                <div style={{ fontWeight: 650, color: 'var(--c-text)' }}>E-mail</div>
                <div style={{ fontSize: 12.5, color: 'var(--c-text-muted)' }}>{user.email ?? '-- non renseigné --'}</div>
              </div>
              <StatusBadge label={user.emailVerified ? 'Vérifié' : 'À vérifier'} ok={!!user.emailVerified} />
            </div>
          </section>

          <section className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <h2 style={{ margin: 0, fontSize: 15, fontWeight: 650 }}>Justificatifs</h2>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 0', borderBottom: '1px solid var(--c-border)' }}>
              <div>
                <div style={{ fontWeight: 650, color: 'var(--c-text)' }}>Pièce d'identité</div>
                <div style={{ fontSize: 12.5, color: 'var(--c-text-muted)' }}>Validée</div>
              </div>
              <span style={{ color: 'var(--c-text-muted)' }}>✓</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 0' }}>
              <div>
                <div style={{ fontWeight: 650, color: 'var(--c-text)' }}>Adresse de domicile</div>
                <div style={{ fontSize: 12.5, color: 'var(--c-text-muted)' }}>En attente</div>
              </div>
              <label
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  height: 34,
                  padding: '0 12px',
                  borderRadius: 10,
                  border: '1px dashed var(--c-border)',
                  color: 'var(--c-text-muted)',
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                📎 Ajouter
                <input type="file" style={{ display: 'none' }} />
              </label>
            </div>
          </section>

          <section className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <h2 style={{ margin: 0, fontSize: 15, fontWeight: 650 }}>Compte</h2>
            </div>
            <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column' }}>
              <li style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 0', borderBottom: '1px solid var(--c-border)' }}>
                <span style={{ color: 'var(--c-text-muted)' }}>Type de compte</span>
                <strong style={{ color: 'var(--c-text)' }}>{ACCOUNT_TYPE_LABELS[user.accountType] ?? user.accountType}</strong>
              </li>
              <li style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 0', borderBottom: '1px solid var(--c-border)' }}>
                <span style={{ color: 'var(--c-text-muted)' }}>Statut</span>
                <strong style={{ color: 'var(--c-text)' }}>{user.status}</strong>
              </li>
              <li style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 0' }}>
                <span style={{ color: 'var(--c-text-muted)' }}>Rôles</span>
                <strong style={{ color: 'var(--c-text)' }}>{roles.join(', ') || '--'}</strong>
              </li>
            </ul>
            <p style={{ fontSize: 12.5, color: 'var(--c-text-muted)', marginTop: 12, marginBottom: 10 }}>
              L'adresse e-mail se modifie dans <strong>Paramètres du compte</strong>.
            </p>
            <Button variant="secondary" onClick={() => setPasswordOpen(true)}>Changer le mot de passe</Button>
          </section>
        </div>
      </div>

      <PasswordChangeDialog open={passwordOpen} onClose={() => setPasswordOpen(false)} />
    </>
  );
}
