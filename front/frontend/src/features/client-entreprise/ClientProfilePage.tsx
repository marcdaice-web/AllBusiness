// Mon profil — informations personnelles, photo et statut du compte.
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Camera, Eye, EyeOff, KeyRound, Mail, MapPin, Phone, ShieldCheck, Trash2 } from 'lucide-react';
import { ApiError } from '../../api/client';
import { authApi, kycApi, usersApi, type MyKycCase } from '../../api/endpoints';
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
  const [form, setForm] = useState({ businessName: '', firstName: '', lastName: '', phone: '', address: '', city: '' });
  const [kyc, setKyc] = useState<MyKycCase | null>(null);
  const [loadingKyc, setLoadingKyc] = useState(true);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [saving, setSaving] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [showPw, setShowPw] = useState(false);
  const [pwVisible, setPwVisible] = useState({ current: false, next: false, confirm: false });
  const [pw, setPw] = useState({ current: '', next: '', confirm: '' });
  const [pwBusy, setPwBusy] = useState(false);
  const [pwError, setPwError] = useState('');
  const [pwInfo, setPwInfo] = useState('');

  useEffect(() => {
    setForm({
      businessName: user?.businessName ?? '',
      firstName: user?.firstName ?? '',
      lastName: user?.lastName ?? '',
      phone: user?.phone ?? '',
      address: user?.address ?? '',
      city: user?.city ?? '',
    });
  }, [user?.firstName, user?.lastName, user?.phone, user?.address]);

  useEffect(() => {
    void kycApi.me()
      .then((list) => setKyc((Array.isArray(list) ? list : [])[0] ?? null))
      .catch(() => undefined)
      .finally(() => setLoadingKyc(false));
  }, []);

  if (!user) return null;

  const dirty =
    form.businessName.trim() !== (user.businessName ?? '') ||
    form.firstName.trim() !== (user.firstName ?? '') ||
    form.lastName.trim() !== (user.lastName ?? '') ||
    form.phone.trim() !== (user.phone ?? '') ||
    form.address.trim() !== (user.address ?? '') ||
    form.city.trim() !== (user.city ?? '');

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
        businessName: form.businessName.trim(),
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        phone: form.phone.trim(),
        ...(form.address.trim() ? { address: form.address.trim() } : {}),
        ...(form.city.trim() ? { city: form.city.trim() } : {}),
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
      setShowPw(false);
      setPwInfo('Mot de passe modifié. Les autres sessions ont été fermées.');
    } catch (err) {
      setPwError(err instanceof ApiError ? err.message : 'Changement de mot de passe refusé.');
    } finally {
      setPwBusy(false);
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
        actions={<button type="button" className="cp-btn cp-btn--secondary" onClick={() => navigate('/espace-entreprise/parametres')}>Paramètres du compte</button>}
      />

      {error ? <CAlert kind="error">{error}</CAlert> : null}
      {info ? <CAlert kind="success">{info}</CAlert> : null}

      <div className="cp-detail-grid">
        <div className="cp-stack">
          <CPanel title="Profil de l'entreprise et du représentant">
            <div className="cp-profile-head" style={{ marginBottom: 18 }}>
              <div className="cp-profile-avatar">
                {avatarUrl ? <img src={avatarUrl} alt="Photo de profil" /> : initialsOf(user)}
              </div>
              <div style={{ flex: 1, minWidth: 180 }}>
                <div style={{ fontSize: 18, fontWeight: 750 }}>{user?.businessName || displayName(user)}</div>
                <div className="cp-hint">Client entreprise · {user.email || user.phone || '—'}</div>
                <div className="cp-row" style={{ marginTop: 9 }}>
                  <input ref={fileRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={(e) => void uploadAvatar(e.target.files?.[0])} />
                  <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" disabled={avatarBusy} onClick={() => fileRef.current?.click()}>
                    <Camera size={14} /> {avatarUrl ? 'Remplacer la photo' : 'Ajouter une photo'}
                  </button>
                  {avatarUrl ? <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" disabled={avatarBusy} onClick={() => void removeAvatar()}><Trash2 size={14} /> Supprimer</button> : null}
                </div>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '0 16px' }}>
              <div>
                <label className="cp-field"><span>Nom de l'entreprise</span><input className="cp-input" value={form.businessName} onChange={(e) => setForm({ ...form, businessName: e.target.value })} placeholder="Raison sociale" /></label>
                <label className="cp-field"><span>Ville</span><input className="cp-input" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} placeholder="Ville" /></label>
                <label className="cp-field"><span>Adresse de l'entreprise</span><input className="cp-input" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} placeholder="Adresse" /></label>
                <label className="cp-field"><span>Adresse e-mail</span><input className="cp-input" value={user.email ?? ''} readOnly /><small className="cp-hint">Modifiable dans Paramètres, avec confirmation par code.</small></label>
              </div>
              <div>
                <label className="cp-field"><span>Prénom du représentant</span><input className="cp-input" value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} /></label>
                <label className="cp-field"><span>Nom du représentant</span><input className="cp-input" value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} /></label>
                <div className="cp-field">
                  {!showPw ? (
                    <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" style={{ alignSelf: 'flex-start' }} onClick={() => { setShowPw(true); setPwError(''); setPwInfo(''); }}>
                      <KeyRound size={14} /> Changer de mot de passe
                    </button>
                  ) : (
                    <form onSubmit={changePassword} style={{ border: '1px solid var(--cp-line)', borderRadius: 10, padding: 12 }}>
                      <strong style={{ display: 'block', fontSize: 13, marginBottom: 8 }}>Changer de mot de passe</strong>
                      {pwError ? <CAlert kind="error">{pwError}</CAlert> : null}
                      {pwInfo ? <CAlert kind="success">{pwInfo}</CAlert> : null}
                      <div className="cp-field"><span>Mot de passe actuel *</span><div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}><input type={pwVisible.current ? 'text' : 'password'} className="cp-input" style={{ paddingRight: 40 }} value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} autoComplete="current-password" required /><button type="button" onClick={() => setPwVisible((v) => ({ ...v, current: !v.current }))} aria-label={pwVisible.current ? 'Masquer le mot de passe' : 'Afficher le mot de passe'} style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', background: 'transparent', border: 0, cursor: 'pointer', color: 'var(--cp-text-muted, #666)', padding: 4 }}>{pwVisible.current ? <EyeOff size={16} /> : <Eye size={16} />}</button></div></div>
                      <div className="cp-field"><span>Nouveau mot de passe *</span><div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}><input type={pwVisible.next ? 'text' : 'password'} className="cp-input" style={{ paddingRight: 40 }} value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} autoComplete="new-password" required /><button type="button" onClick={() => setPwVisible((v) => ({ ...v, next: !v.next }))} aria-label={pwVisible.next ? 'Masquer le mot de passe' : 'Afficher le mot de passe'} style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', background: 'transparent', border: 0, cursor: 'pointer', color: 'var(--cp-text-muted, #666)', padding: 4 }}>{pwVisible.next ? <EyeOff size={16} /> : <Eye size={16} />}</button></div></div>
                      <div className="cp-field"><span>Confirmation *</span><div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}><input type={pwVisible.confirm ? 'text' : 'password'} className="cp-input" style={{ paddingRight: 40 }} value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} autoComplete="new-password" required /><button type="button" onClick={() => setPwVisible((v) => ({ ...v, confirm: !v.confirm }))} aria-label={pwVisible.confirm ? 'Masquer le mot de passe' : 'Afficher le mot de passe'} style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', background: 'transparent', border: 0, cursor: 'pointer', color: 'var(--cp-text-muted, #666)', padding: 4 }}>{pwVisible.confirm ? <EyeOff size={16} /> : <Eye size={16} />}</button></div></div>
                      <p className="cp-hint">10 caractères minimum, une majuscule et un chiffre.</p>
                      <div className="cp-row" style={{ marginTop: 8 }}>
                        <button type="submit" className="cp-btn cp-btn--primary cp-btn--sm" disabled={pwBusy || !pw.current || !pw.next || !pw.confirm}>{pwBusy ? 'Modification…' : 'Confirmer'}</button>
                        <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => { setShowPw(false); setPw({ current: '', next: '', confirm: '' }); setPwError(''); }}>Annuler</button>
                      </div>
                    </form>
                  )}
                  {!showPw && pwInfo ? <CAlert kind="success">{pwInfo}</CAlert> : null}
                </div>
                <label className="cp-field"><span>Téléphone du représentant</span><input className="cp-input" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="+242 06 000 00 00" /></label>
              </div>
            </div>
            <div className="cp-row" style={{ marginTop: 8 }}>
              <button type="button" className="cp-btn cp-btn--primary" disabled={!dirty || saving} onClick={() => void save()}>{saving ? 'Enregistrement…' : 'Enregistrer les modifications'}</button>
              {dirty ? <button type="button" className="cp-btn cp-btn--ghost" onClick={() =>     setForm({ businessName: user.businessName ?? '', firstName: user.firstName ?? '', lastName: user.lastName ?? '', phone: user.phone ?? '', address: user.address ?? '', city: user.city ?? '' })}>Annuler</button> : null}
            </div>
          </CPanel>

          <CPanel title="Coordonnées et appartenance">
            <div className="cp-kv"><span><Mail size={13} style={{ verticalAlign: '-2px' }} /> E-mail</span><strong>{user.email || '—'}</strong></div>
            <div className="cp-kv"><span><Phone size={13} style={{ verticalAlign: '-2px' }} /> Téléphone</span><strong>{user.phone || '—'}</strong></div>
            <div className="cp-kv"><span><MapPin size={13} style={{ verticalAlign: '-2px' }} /> Ville / quartier</span><strong>{[user.city, user.zone].filter(Boolean).join(' · ') || 'Non renseigné'}</strong></div>
            <div className="cp-kv"><span>Adresse</span><strong>{user.address || 'Non renseignée'}</strong></div>
            <div className="cp-kv"><span>Type de compte</span><strong>Client entreprise</strong></div>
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
                <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" style={{ marginTop: 12 }} onClick={() => navigate('/espace-entreprise/kyc')}>
                  {kyc ? 'Consulter mon dossier' : 'Soumettre mon identification'}
                </button>
              </>
            )}
          </CPanel>

        </div>
      </div>
    </>
  );
}
