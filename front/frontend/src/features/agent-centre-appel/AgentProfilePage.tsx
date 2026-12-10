// Profil de l'agent du centre d'appels — informations personnelles et
// justificatifs (pièce d'identité, justificatif de domicile).
// Les justificatifs se déposent en fichier ou photo ; leur statut (en attente,
// validé, rejeté) est affiché et ils peuvent être consultés puis remplacés.
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Eye, FileCheck2, FileText, IdCard, KeyRound, RefreshCw, Trash2, Upload, X } from 'lucide-react';
import { ApiError } from '../../api/client';
import { usersApi, type UserDocument } from '../../api/endpoints';
import { PasswordChangeDialog } from '../../components/PasswordChangeDialog';
import { useAuth } from '../../auth/AuthContext';
import { useAvatarUrl } from '../../common/hooks/useAvatarUrl';
import { formatDate } from '../../common/format';
import { AgentSpinner } from './agent-ui';

const DOC_LABELS: Record<UserDocument['documentType'], string> = {
  identity_document: 'Pièce d’identité',
  identity_document_recto: 'Pièce d’identité — recto',
  identity_document_verso: 'Pièce d’identité — verso',
  passport: 'Passeport',
  passport_photo_1: 'Passeport — photo 1',
  passport_photo_2: 'Passeport — photo 2',
  proof_of_address: 'Justificatif de domicile',
};

const STATUS_META: Record<UserDocument['status'], { label: string; tone: string }> = {
  pending: { label: 'En attente', tone: 'warning' },
  validated: { label: 'Validé', tone: 'success' },
  rejected: { label: 'Rejeté', tone: 'danger' },
};

function normalizePhone(raw: string): string {
  return raw.replace(/[\s().-]/g, '');
}

export function AgentProfilePage() {
  const { user, refresh } = useAuth();
  const [form, setForm] = useState({
    firstName: user?.firstName ?? '',
    lastName: user?.lastName ?? '',
    phone: user?.phone ?? '',
    address: user?.address ?? '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  const [documents, setDocuments] = useState<UserDocument[]>([]);
  const avatarUrl = useAvatarUrl(user?.avatarUrl ?? null);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [geo, setGeo] = useState(user?.geolocation ?? '');
  const [docsLoading, setDocsLoading] = useState(true);
  const [docsError, setDocsError] = useState('');
  const [uploading, setUploading] = useState<UserDocument['documentType'] | null>(null);
  const [preview, setPreview] = useState<{ url: string; name: string; mime: string } | null>(null);
  const [avatarOpen, setAvatarOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const identityRectoInput = useRef<HTMLInputElement | null>(null);
  const identityVersoInput = useRef<HTMLInputElement | null>(null);
  const avatarInput = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setForm({
      firstName: user?.firstName ?? '',
      lastName: user?.lastName ?? '',
      phone: user?.phone ?? '',
      address: user?.address ?? '',
    });
    setGeo(user?.geolocation ?? '');
  }, [user?.firstName, user?.lastName, user?.phone, user?.address, user?.geolocation]);

  const loadDocuments = useCallback(async () => {
    setDocsLoading(true);
    try {
      setDocuments(await usersApi.documents());
      setDocsError('');
    } catch (err) {
      setDocsError(err instanceof ApiError ? err.message : 'Les justificatifs sont indisponibles.');
    } finally {
      setDocsLoading(false);
    }
  }, []);

  useEffect(() => { void loadDocuments(); }, [loadDocuments]);
  useEffect(() => { if (!info) return; const t = window.setTimeout(() => setInfo(''), 2000); return () => window.clearTimeout(t); }, [info]);

  if (!user) return null;

  const dirty =
    form.firstName !== (user.firstName ?? '') ||
    form.lastName !== (user.lastName ?? '') ||
    normalizePhone(form.phone) !== normalizePhone(user.phone ?? '') ||
    form.address !== (user.address ?? '') ||
    geo !== (user.geolocation ?? '');

  const save = async () => {
    setError('');
    setInfo('');
    const normalized = normalizePhone(form.phone);
    if (normalized && !/^\+?[0-9]{8,15}$/.test(normalized)) {
      setError('Numéro invalide : 8 à 15 chiffres, format international.');
      return;
    }
    if (form.firstName.trim().length < 2 || form.lastName.trim().length < 2) {
      setError('Le prénom et le nom doivent contenir au moins 2 caractères.');
      return;
    }
    setSaving(true);
    try {
      await usersApi.updateMe({
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        ...(normalized ? { phone: normalized } : {}),
        ...(form.address.trim() ? { address: form.address.trim() } : {}),
        ...(geo !== (user?.geolocation ?? '') ? { geolocation: geo.trim() } : {}),
      });
      await refresh();
      setInfo('Informations personnelles enregistrées : prénom, nom, téléphone, adresse et géolocalisation mis à jour.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Enregistrement impossible.');
    } finally {
      setSaving(false);
    }
  };

  const docOf = (type: UserDocument['documentType']) =>
    documents.find((doc) => doc.documentType === type) ?? null;

  const upload = async (file: File | undefined, type: UserDocument['documentType']) => {
    if (!file) return;
    setDocsError('');
    setInfo('');
    if (!/^(image\/(png|jpeg|webp)|application\/pdf)$/.test(file.type)) {
      setDocsError('Format accepté : PNG, JPEG, WebP ou PDF.');
      return;
    }
    setUploading(type);
    try {
      await usersApi.uploadDocument(file, type);
      await loadDocuments();
      setInfo(`${DOC_LABELS[type]} déposé. Statut : en attente de validation.`);
    } catch (err) {
      setDocsError(err instanceof ApiError ? err.message : 'Dépôt du document impossible.');
    } finally {
      setUploading(null);
      if (identityRectoInput.current) identityRectoInput.current.value = '';
      if (identityVersoInput.current) identityVersoInput.current.value = '';
    }
  };

  const removeDocument = async (doc: UserDocument) => {
    setDocsError('');
    setInfo('');
    try {
      await usersApi.removeDocument(doc.publicId);
      await loadDocuments();
      setInfo(`${DOC_LABELS[doc.documentType]} supprimé.`);
    } catch (err) {
      setDocsError(err instanceof ApiError ? err.message : 'Suppression du document impossible.');
    }
  };

  const uploadAvatar = async (file: File | undefined) => {
    if (!file) return;
    setAvatarBusy(true);
    try {
      if (!file.type.startsWith('image/')) throw new Error('La photo doit être une image (JPG, PNG, WebP).');
      if (file.size > 3 * 1024 * 1024) throw new Error('Photo trop volumineuse : 3 Mo maximum.');
      await usersApi.uploadAvatar(file);
      await refresh();
      setInfo('Photo de profil mise à jour.');
    } catch (err) {
      setDocsError(err instanceof ApiError ? err.message : err instanceof Error ? err.message : 'Téléversement impossible.');
    } finally {
      setAvatarBusy(false);
      if (avatarInput.current) avatarInput.current.value = '';
    }
  };

  const removeAvatar = async () => {
    setAvatarBusy(true);
    try {
      await usersApi.removeAvatar();
      await refresh();
      setInfo('Photo de profil supprimée.');
    } catch (err) {
      setDocsError(err instanceof ApiError ? err.message : 'Suppression impossible.');
    } finally {
      setAvatarBusy(false);
    }
  };

  const openDocument = async (doc: UserDocument) => {
    setDocsError('');
    try {
      const url = await usersApi.documentFileUrl(doc.publicId);
      setPreview({ url, name: doc.originalName, mime: doc.originalName.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/*' });
    } catch (err) {
      setDocsError(err instanceof ApiError ? err.message : 'Consultation du document impossible.');
    }
  };

  const renderDocument = (type: UserDocument['documentType'], inputRef: { current: HTMLInputElement | null }, icon: ReactNode) => {
    const doc = docOf(type);
    const meta = doc ? STATUS_META[doc.status] : null;
    return (
      <article className="agent-doc-card">
        <div className="agent-doc-card__head">
          <span className="agent-doc-card__icon">{icon}</span>
          <div>
            <strong>{DOC_LABELS[type]}</strong>
            {doc ? <small>{doc.originalName}</small> : <small>Aucun document déposé.</small>}
          </div>
          {meta ? <span className={`cp-badge cp-badge--${meta.tone}`}>{meta.label}</span> : null}
        </div>
        {doc ? (
          <>
            <p className="agent-doc-card__date">Déposé le {formatDate(doc.createdAt)}</p>
            {doc.status === 'rejected' && doc.reason ? <p className="agent-doc-card__reason">Motif : {doc.reason}</p> : null}
            <div className="agent-doc-card__actions">
              <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" onClick={() => void openDocument(doc)}>
                <Eye size={14} /> Consulter
              </button>
              <button
                type="button"
                className="cp-btn cp-btn--ghost cp-btn--sm"
                disabled={uploading === type}
                onClick={() => inputRef.current?.click()}
              >
                <RefreshCw size={14} /> {uploading === type ? 'Envoi…' : 'Remplacer'}
              </button>
              <button
                type="button"
                className="cp-btn cp-btn--ghost cp-btn--sm"
                onClick={() => void removeDocument(doc)}
                title="Supprimer ce justificatif"
              >
                <Trash2 size={14} /> Supprimer
              </button>
            </div>
          </>
        ) : (
          <button
            type="button"
            className="cp-btn cp-btn--primary cp-btn--sm"
            disabled={uploading === type}
            onClick={() => inputRef.current?.click()}
          >
            <Upload size={14} /> {uploading === type ? 'Envoi…' : 'Ajouter un justificatif'}
          </button>
        )}
        <input
          ref={inputRef}
          type="file"
          hidden
          accept="image/png,image/jpeg,image/webp,application/pdf"
          onChange={(event) => void upload(event.target.files?.[0], type)}
        />
      </article>
    );
  };

  return (
    <>
      <header className="cp-page-head">
        <div>
          <h1>Profil</h1>
          <p>Vos informations personnelles et les justificatifs de votre compte.</p>
        </div>
      </header>

      {error ? <div className="cp-alert cp-alert--error">{error}</div> : null}
      {info ? <div className="cp-alert cp-alert--success">{info}</div> : null}

      <div className="agent-profile-grid">
        <section className="cp-card agent-detail-card">
          <div className="cp-card__head">
            <div><h2>Informations personnelles</h2><p>Vos nom, prénom et téléphone de contact.</p></div>
          </div>
          <div className="cp-card__body">
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
              <button type="button" onClick={() => setAvatarOpen(true)} style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer' }} title="Voir et gérer la photo de profil">
                {avatarUrl ? (
                  <img src={avatarUrl} alt="Photo de profil" style={{ width: 56, height: 56, borderRadius: '50%', objectFit: 'cover', border: '1px solid var(--cl-line)' }} />
                ) : (
                  <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 56, height: 56, borderRadius: '50%', background: 'var(--cl-primary-soft)', color: 'var(--cl-primary)', fontWeight: 600 }}>
                    {(user.firstName?.charAt(0) ?? '') + (user.lastName?.charAt(0) ?? '')}
                  </span>
                )}
              </button>
              <input ref={avatarInput} type="file" accept="image/*" hidden onChange={(e) => void uploadAvatar(e.target.files?.[0])} />
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" disabled={avatarBusy} onClick={() => avatarInput.current?.click()}>
                  {avatarBusy ? 'Envoi…' : avatarUrl ? 'Remplacer' : 'Ajouter'}
                </button>
                {avatarUrl ? (
                  <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" disabled={avatarBusy} onClick={() => void removeAvatar()}>
                    Supprimer
                  </button>
                ) : null}
              </div>
              <span className="cp-hint">Cliquez sur l’avatar pour gérer la photo. Image privée, 3 Mo maximum.</span>
            </div>
            <div className="agent-profile-fields">
              <label className="cp-field"><span>Prénom</span><input className="cp-input" value={form.firstName} onChange={(e) => setForm((f) => ({ ...f, firstName: e.target.value }))} /></label>
              <label className="cp-field"><span>Nom</span><input className="cp-input" value={form.lastName} onChange={(e) => setForm((f) => ({ ...f, lastName: e.target.value }))} /></label>
              <label className="cp-field agent-field--narrow"><span>Téléphone</span><input className="cp-input" value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} placeholder="+242 06 000 00 00" /></label>
              <label className="cp-field agent-field--narrow"><span>Adresse e-mail</span><input className="cp-input" value={user.email ?? ''} readOnly disabled /></label>
              <div style={{ gridColumn: '1 / -1', display: 'flex', alignItems: 'flex-end', gap: 10, flexWrap: 'wrap' }}>
                <label className="cp-field" style={{ flex: '1 1 260px' }}><span>Adresse</span><input className="cp-input" value={form.address} onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))} placeholder="Adresse physique" /></label>
                <button
                  type="button"
                  className="cp-btn cp-btn--secondary cp-btn--sm agent-password-btn"
                  onClick={() => setPasswordOpen(true)}
                >
                  <KeyRound size={14} /> Changer le mot de passe
                </button>
              </div>
              <label className="cp-field" style={{ gridColumn: '1 / -1' }}>
                <span>Localisation de l’adresse (Google Maps)</span>
                <input
                  className="cp-input"
                  value={geo}
                  onChange={(e) => setGeo(e.target.value)}
                  placeholder="https://maps.google.com/?q=latitude,longitude"
                />
              </label>
              <div className="agent-profile-fields__geo-actions" style={{ gridColumn: '1 / -1', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="cp-btn cp-btn--secondary cp-btn--sm"
                  onClick={() => {
                    if (!navigator.geolocation) { setDocsError('Géolocalisation non disponible sur cet appareil.'); return; }
                    navigator.geolocation.getCurrentPosition(
                      (position) => setGeo(`https://maps.google.com/?q=${position.coords.latitude},${position.coords.longitude}`),
                      () => setDocsError('Géolocalisation refusée.'),
                    );
                  }}
                >
                  Renseigner via Google Maps
                </button>
                {geo ? <a className="cp-btn cp-btn--ghost cp-btn--sm" href={geo} target="_blank" rel="noreferrer">Ouvrir dans Google Maps</a> : null}
              </div>
            </div>
            <p className="cp-hint">L’adresse e-mail se modifie dans les paramètres du compte.</p>
            <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" disabled={saving || !dirty} onClick={() => void save()}>
              {saving ? 'Enregistrement…' : 'Enregistrer'}
            </button>
          </div>
        </section>

        <section className="cp-card agent-detail-card">
          <div className="cp-card__head">
            <div>
              <h2>Justificatifs</h2>
              <p>Pièce d’identité — recto et verso.</p>
            </div>
          </div>
          <div className="cp-card__body">
            {docsError ? <div className="cp-alert cp-alert--error">{docsError}</div> : null}
            <p className="cp-hint">
              La pièce d’identité doit comporter le numéro CNI, le nom, les prénoms, la date et le lieu de
              naissance, le sexe, le domicile ou l’adresse, ainsi que la date d’émission et d’expiration.
              Les deux faces (recto et verso) sont exigées.
            </p>
            {docsLoading ? <AgentSpinner label="Chargement des justificatifs…" /> : (
              <div className="agent-doc-grid">
                {renderDocument('identity_document_recto', identityRectoInput, <IdCard size={18} />)}
                {renderDocument('identity_document_verso', identityVersoInput, <IdCard size={18} />)}
              </div>
            )}
          </div>
        </section>
      </div>

      <PasswordChangeDialog open={passwordOpen} onClose={() => setPasswordOpen(false)} />

      {avatarOpen ? (
        <div className="cp-modal-backdrop" role="presentation" onClick={() => setAvatarOpen(false)}>
          <div className="cp-modal" role="dialog" aria-modal="true" aria-label="Photo de profil" onClick={(event) => event.stopPropagation()}>
            <div className="cp-modal__head">
              <div><h2>Photo de profil</h2><small>Image privée, visible uniquement par votre compte.</small></div>
              <button type="button" className="cp-modal__close" onClick={() => setAvatarOpen(false)} aria-label="Fermer"><X size={16} /></button>
            </div>
            <div className="cp-modal__body" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
              {avatarUrl ? (
                <img src={avatarUrl} alt="Photo de profil" style={{ width: 160, height: 160, borderRadius: '50%', objectFit: 'cover', border: '1px solid var(--cp-line)' }} />
              ) : (
                <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 160, height: 160, borderRadius: '50%', background: 'var(--cp-primary-soft)', color: 'var(--cp-primary)', fontWeight: 700, fontSize: 42 }}>
                  {(user.firstName?.charAt(0) ?? '') + (user.lastName?.charAt(0) ?? '')}
                </span>
              )}
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
                <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" disabled={avatarBusy} onClick={() => avatarInput.current?.click()}>
                  {avatarBusy ? 'Envoi…' : avatarUrl ? 'Remplacer' : 'Importer'}
                </button>
                {avatarUrl ? (
                  <button type="button" className="cp-btn cp-btn--danger cp-btn--sm" disabled={avatarBusy} onClick={() => void removeAvatar()}>
                    Supprimer
                  </button>
                ) : null}
              </div>
              <p className="cp-hint">Formats JPG, PNG, WebP — 3 Mo maximum.</p>
            </div>
          </div>
        </div>
      ) : null}

      {preview ? (
        <div className="cp-modal-backdrop" role="presentation" onClick={() => setPreview(null)}>
          <div className="cp-modal cp-modal--lg agent-image-modal" role="dialog" aria-modal="true" aria-label={preview.name} onClick={(e) => e.stopPropagation()}>
            <div className="cp-modal__head">
              <div><h2>{preview.name}</h2><small>Document privé, visible uniquement par vous.</small></div>
              <button type="button" className="cp-modal__close" onClick={() => setPreview(null)} aria-label="Fermer"><X size={16} /></button>
            </div>
            <div className="cp-modal__body">
              {preview.mime === 'application/pdf' ? (
                <iframe src={preview.url} title={preview.name} className="agent-doc-iframe" />
              ) : (
                <img src={preview.url} alt={preview.name} className="agent-image-modal__img" />
              )}
              <p className="cp-hint"><FileText size={13} /> Document consulté via votre session sécurisée.</p>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
