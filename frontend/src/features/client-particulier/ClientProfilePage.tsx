// Mon profil — informations personnelles, photo et statut du compte.
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Camera, Mail, MapPin, Phone, ShieldCheck, Trash2, UserRound } from 'lucide-react';
import { ApiError } from '../../api/client';
import { kycApi, usersApi, type MyKycCase } from '../../api/endpoints';
import { useAuth } from '../../auth/AuthContext';
import { useAvatarUrl } from '../../common/hooks/useAvatarUrl';
import {
  CAlert,
  CPageHead,
  CPanel,
  CSpinner,
  StatusBadge,
  displayName,
  errorMessage,
  formatDate,
  initialsOf,
  labelFor,
} from './client-ui';

const AVATAR_MAX = 3 * 1024 * 1024;

export function ClientProfilePage() {
  const { user, refresh } = useAuth();
  const navigate = useNavigate();
  const avatarUrl = useAvatarUrl(user?.avatarUrl ?? null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [form, setForm] = useState({ firstName: '', lastName: '', phone: '' });
  const [kyc, setKyc] = useState<MyKycCase | null>(null);
  const [loadingKyc, setLoadingKyc] = useState(true);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [saving, setSaving] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);

  useEffect(() => {
    setForm({
      firstName: user?.firstName ?? '',
      lastName: user?.lastName ?? '',
      phone: user?.phone ?? '',
    });
  }, [user?.firstName, user?.lastName, user?.phone]);

  useEffect(() => {
    void kycApi.me()
      .then((list) => setKyc((Array.isArray(list) ? list : [])[0] ?? null))
      .catch(() => undefined)
      .finally(() => setLoadingKyc(false));
  }, []);

  if (!user) return null;

  const dirty =
    form.firstName.trim() !== (user.firstName ?? '') ||
    form.lastName.trim() !== (user.lastName ?? '') ||
    form.phone.trim() !== (user.phone ?? '');

  const save = async () => {
    setError('');
    setInfo('');
    if (form.firstName.trim().length < 2 || form.lastName.trim().length < 2) {
      setError('Le prénom et le nom doivent contenir au moins 2 caractères.');
      return;
    }
    if (!/^\+?[0-9]{8,15}$/.test(form.phone.trim())) {
      setError('Numéro invalide : 8 à 15 chiffres, format international.');
      return;
    }
    setSaving(true);
    try {
      await usersApi.updateMe({
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        phone: form.phone.trim(),
      });
      await refresh();
      setInfo('Profil mis à jour.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Enregistrement impossible.');
    } finally {
      setSaving(false);
    }
  };

  const uploadAvatar = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    setInfo('');
    if (!file.type.startsWith('image/')) {
      setError('Choisissez une image (JPEG, PNG, WebP…).');
      return;
    }
    if (file.size > AVATAR_MAX) {
      setError('Photo trop volumineuse : 3 Mo maximum.');
      return;
    }
    setAvatarBusy(true);
    try {
      await usersApi.uploadAvatar(file);
      await refresh();
      setInfo('Photo de profil mise à jour.');
    } catch (err) {
      setError(errorMessage(err, 'Téléversement impossible.'));
    } finally {
      setAvatarBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const removeAvatar = async () => {
    setAvatarBusy(true);
    setError('');
    try {
      await usersApi.removeAvatar();
      await refresh();
      setInfo('Photo de profil supprimée. Les initiales sont affichées.');
    } catch (err) {
      setError(errorMessage(err, 'Suppression impossible.'));
    } finally {
      setAvatarBusy(false);
    }
  };

  const kycTone = kyc?.status === 'approved' ? 'success' : kyc?.status === 'rejected' ? 'danger' : kyc?.status ? 'warning' : 'neutral';

  return (
    <>
      <CPageHead
        eyebrow="Mon compte"
        title="Mon profil"
        subtitle="Vos informations personnelles, votre photo et l'état de votre identification."
        actions={<button type="button" className="cp-btn cp-btn--secondary" onClick={() => navigate('/espace-client/parametres')}>Paramètres du compte</button>}
      />

      {error ? <CAlert kind="error">{error}</CAlert> : null}
      {info ? <CAlert kind="success">{info}</CAlert> : null}

      <div className="cp-detail-grid">
        <div className="cp-stack">
          <CPanel title="Informations personnelles">
            <div className="cp-profile-head" style={{ marginBottom: 18 }}>
              <div className="cp-profile-avatar">
                {avatarUrl ? <img src={avatarUrl} alt="Photo de profil" /> : initialsOf(user)}
              </div>
              <div style={{ flex: 1, minWidth: 180 }}>
                <div style={{ fontSize: 18, fontWeight: 750 }}>{displayName(user)}</div>
                <div className="cp-hint">Client particulier · {user.email || user.phone || '—'}</div>
                <div className="cp-row" style={{ marginTop: 9 }}>
                  <input ref={fileRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={(e) => void uploadAvatar(e.target.files?.[0])} />
                  <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" disabled={avatarBusy} onClick={() => fileRef.current?.click()}>
                    <Camera size={14} /> {avatarUrl ? 'Remplacer la photo' : 'Ajouter une photo'}
                  </button>
                  {avatarUrl ? <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" disabled={avatarBusy} onClick={() => void removeAvatar()}><Trash2 size={14} /> Supprimer</button> : null}
                </div>
              </div>
            </div>

            <div className="cp-form-grid">
              <label className="cp-field"><span>Prénom</span><input className="cp-input" value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} /></label>
              <label className="cp-field"><span>Nom</span><input className="cp-input" value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} /></label>
              <label className="cp-field"><span>Téléphone</span><input className="cp-input" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="+242 06 000 00 00" /></label>
              <label className="cp-field"><span>Adresse e-mail</span><input className="cp-input" value={user.email ?? ''} readOnly /><small className="cp-hint">Modifiable dans Paramètres, avec confirmation par code.</small></label>
            </div>
            <div className="cp-row" style={{ marginTop: 8 }}>
              <button type="button" className="cp-btn cp-btn--primary" disabled={!dirty || saving} onClick={() => void save()}>{saving ? 'Enregistrement…' : 'Enregistrer les modifications'}</button>
              {dirty ? <button type="button" className="cp-btn cp-btn--ghost" onClick={() => setForm({ firstName: user.firstName ?? '', lastName: user.lastName ?? '', phone: user.phone ?? '' })}>Annuler</button> : null}
            </div>
          </CPanel>

          <CPanel title="Coordonnées et appartenance">
            <div className="cp-kv"><span><Mail size={13} style={{ verticalAlign: '-2px' }} /> E-mail</span><strong>{user.email || '—'}</strong></div>
            <div className="cp-kv"><span><Phone size={13} style={{ verticalAlign: '-2px' }} /> Téléphone</span><strong>{user.phone || '—'}</strong></div>
            <div className="cp-kv"><span><MapPin size={13} style={{ verticalAlign: '-2px' }} /> Ville / quartier</span><strong>{[user.city, user.zone].filter(Boolean).join(' · ') || 'Non renseigné'}</strong></div>
            <div className="cp-kv"><span>Adresse</span><strong>{user.address || 'Non renseignée'}</strong></div>
            <div className="cp-kv"><span>Type de compte</span><strong>Client particulier</strong></div>
            <div className="cp-kv"><span>Statut du compte</span><strong>{user.status === 'active' ? 'Actif' : user.status}</strong></div>
          </CPanel>
        </div>

        <div className="cp-stack">
          <CPanel title="Identification (KYC)" subtitle="Statut de votre dossier.">
            {loadingKyc ? <CSpinner label="Vérification…" /> : (
              <>
                <div className="cp-row" style={{ marginBottom: 10 }}>
                  <span className="cp-quick__icon" style={{ width: 42, height: 42 }}><ShieldCheck size={19} /></span>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 13.6 }}>{kyc ? labelFor('kyc', kyc.status) : 'Dossier non soumis'}</div>
                    <div className="cp-hint">{kyc ? `Version ${kyc.version} · ${formatDate(kyc.updatedAt)}` : 'Complétez votre identification'}</div>
                  </div>
                </div>
                <span className={`cp-badge cp-badge--${kycTone}`}>{kyc ? labelFor('kyc', kyc.status) : 'À soumettre'}</span>
                {kyc?.decisionReason ? <p className="cp-hint" style={{ marginTop: 9 }}>{kyc.decisionReason}</p> : null}
                <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" style={{ marginTop: 12 }} onClick={() => navigate('/espace-client/kyc')}>
                  {kyc ? 'Consulter mon dossier' : 'Soumettre mon identification'}
                </button>
              </>
            )}
          </CPanel>

          <CPanel title="Sécurité" subtitle="Mot de passe et adresse e-mail.">
            <div className="cp-row" style={{ marginBottom: 10 }}>
              <UserRound size={17} />
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 13, fontWeight: 650 }}>Mot de passe</div>
                <div className="cp-hint">Modifiez-le depuis les paramètres sécurisés.</div>
              </div>
            </div>
            <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" onClick={() => navigate('/espace-client/parametres')}>Gérer la sécurité</button>
          </CPanel>
        </div>
      </div>
    </>
  );
}
