// Comptes internes — gestion professionnelle : tableau, filtres, pagination, consultation détaillée.
import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ApiError } from '../../api/client';
import { usersApi, trackingApi, type AdminUser, type TrackingDetail, type UserDocument } from '../../api/endpoints';
import { useAuth } from '../../auth/AuthContext';
import { Alert, Badge, Button, Empty, Input, Modal, PageHeader, Select, Spinner, DataTable } from '../../components/ui';
import { formatDateTime } from '../../common/format';
import { Eye, EyeOff, Pencil, Power, Trash2, Plus, Search, RefreshCcw, Users, ArrowLeft, KeyRound, Activity } from 'lucide-react';
import './users.css';
import './admin-space.css';

const PAGE_SIZE = 10;

/** Rôles applicatifs proposés à la création d'un compte interne (consigne). */
const CREATABLE_ROLES = [
  { value: 'agent_call', label: "Agent du centre d'appel" },
  { value: 'ops_manager', label: 'Responsable des opérations' },
  { value: 'finance_validator', label: 'Responsable financier' },
];

const DOCUMENT_LABELS: Record<string, string> = {
  identity_document: 'Pièce d’identité',
  identity_document_recto: 'Pièce d’identité — recto',
  identity_document_verso: 'Pièce d’identité — verso',
  proof_of_address: 'Justificatif de domicile',
};

const DOCUMENT_STATUS: Record<string, string> = {
  pending: 'En attente de vérification',
  validated: 'Validé',
  rejected: 'Rejeté',
};

interface InternalUser extends AdminUser {}

export function UsersPage() {
  const { user: me } = useAuth();
  const [users, setUsers] = useState<InternalUser[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [roles, setRoles] = useState<{ code: string; label: string }[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [createStep, setCreateStep] = useState<1 | 2>(1);
  const [createError, setCreateError] = useState('');
  const [showCreatePwd, setShowCreatePwd] = useState(false);
  const [form, setForm] = useState({ email: '', firstName: '', lastName: '', phone: '', password: '', role: 'agent_call', fonction: 'Actionnaire' });
  const [createResult, setCreateResult] = useState<{ email: string; password: string; emailStatus: string } | null>(null);
  const [transferring, setTransferring] = useState<InternalUser | null>(null);
  const [transferPassword, setTransferPassword] = useState('');
  const [showTransferPwd, setShowTransferPwd] = useState(false);
  const [transferReason, setTransferReason] = useState('');
  const [transferError, setTransferError] = useState('');
  const [transferBusy, setTransferBusy] = useState(false);

  // filters
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [searchInput, setSearchInput] = useState('');

  // modals
  const [detail, setDetail] = useState<InternalUser | null>(null);
  const [docError, setDocError] = useState('');
  const [docPreview, setDocPreview] = useState<{ url: string; name: string; mime: string } | null>(null);
  const [editing, setEditing] = useState<InternalUser | null>(null);
  const [editRoles, setEditRoles] = useState<string[]>([]);
  const [editError, setEditError] = useState('');
  const [suspending, setSuspending] = useState<InternalUser | null>(null);
  const [reason, setReason] = useState('');
  const [statusError, setStatusError] = useState('');
  const [resetting, setResetting] = useState<InternalUser | null>(null);
  const [resetPwd, setResetPwd] = useState('');
  const [resetConfirm, setResetConfirm] = useState('');
  const [showResetPwd, setShowResetPwd] = useState(false);
  const [resetResult, setResetResult] = useState('');
  const [resetError, setResetError] = useState('');
  const [resetBusy, setResetBusy] = useState(false);
  // Suivi individuel : données réelles renvoyées par le backend.
  const [tracking, setTracking] = useState<InternalUser | null>(null);
  const [trackingData, setTrackingData] = useState<TrackingDetail | null>(null);
  const [trackingLoading, setTrackingLoading] = useState(false);
  const [trackingError, setTrackingError] = useState('');
  const [deleting, setDeleting] = useState<InternalUser | null>(null);
  const [deletePwd, setDeletePwd] = useState('');
  const [showDeletePwd, setShowDeletePwd] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [deleteBusy, setDeleteBusy] = useState(false);

  // Rubrique « Utilisateurs inscrits » : tableau de tous les comptes réellement
  // inscrits sur la plateforme (tous types), accessible depuis la gestion des comptes.
  // La sous-rubrique « Utilisateurs inscrits » s'ouvre directement depuis le
  // tableau de bord (?vue=inscrits) : aucun clic intermédiaire n'est exigé.
  const [searchParams, setSearchParams] = useSearchParams();
  const [registeredMode, setRegisteredMode] = useState(() => searchParams.get('vue') === 'inscrits');

  useEffect(() => {
    setRegisteredMode(searchParams.get('vue') === 'inscrits');
  }, [searchParams]);

  const openRegistered = (open: boolean) => {
    setRegisteredMode(open);
    const next = new URLSearchParams(searchParams);
    if (open) next.set('vue', 'inscrits');
    else next.delete('vue');
    setSearchParams(next, { replace: true });
  };
  const [registeredUsers, setRegisteredUsers] = useState<InternalUser[]>([]);
  const [registeredTotal, setRegisteredTotal] = useState(0);
  const [registeredPage, setRegisteredPage] = useState(1);
  const [registeredLoading, setRegisteredLoading] = useState(false);
  const [registeredError, setRegisteredError] = useState('');
  const [registeredSearch, setRegisteredSearch] = useState('');
  const [registeredSearchInput, setRegisteredSearchInput] = useState('');
  const [registeredTypeFilter, setRegisteredTypeFilter] = useState('');
  const [registeredStatusFilter, setRegisteredStatusFilter] = useState('');

  // Recherche automatique pendant la saisie (consigne) — pas de bouton « Rechercher ».
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setRegisteredSearch(registeredSearchInput.trim());
      setRegisteredPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [registeredSearchInput]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await usersApi.list({
        page,
        pageSize: PAGE_SIZE,
        scope: 'internal',
        ...(roleFilter ? { role: roleFilter } : {}),
        ...(statusFilter ? { status: statusFilter } : {}),
        ...(search ? { search } : {}),
      });
      const data = res as { items?: InternalUser[]; total?: number } | InternalUser[];
      const raw = Array.isArray(data) ? data : data.items ?? [];
      // L'administrateur principal n'apparaît jamais dans la liste des comptes.
      const list = raw.filter((u) => !(u.roles ?? []).includes('admin'));
      setUsers(list);
      setTotal(Array.isArray(data) ? list.length : Number(data.total ?? list.length));
      setError('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Liste indisponible.');
    } finally {
      setLoading(false);
    }
  }, [page, roleFilter, statusFilter, search]);

  useEffect(() => { void load(); }, [load]);

  const loadRegistered = useCallback(async () => {
    setRegisteredLoading(true);
    setRegisteredError('');
    try {
      const res = await usersApi.list({
        page: registeredPage,
        pageSize: PAGE_SIZE,
        scope: 'all',
        ...(registeredSearch ? { search: registeredSearch } : {}),
        ...(registeredTypeFilter ? { accountType: registeredTypeFilter } : {}),
        ...(registeredStatusFilter ? { status: registeredStatusFilter } : {}),
      });
      const data = res as { items?: InternalUser[]; total?: number } | InternalUser[];
      const raw = Array.isArray(data) ? data : data.items ?? [];
      setRegisteredUsers(raw);
      setRegisteredTotal(Array.isArray(data) ? raw.length : Number(data.total ?? raw.length));
    } catch (err) {
      setRegisteredError(err instanceof ApiError ? err.message : 'Liste indisponible.');
    } finally {
      setRegisteredLoading(false);
    }
  }, [registeredPage, registeredSearch, registeredTypeFilter, registeredStatusFilter]);

  const registeredRoleLabel = (u: InternalUser): string => {
    const roles = u.roles ?? [];
    if (roles.includes('client_company') || u.accountType === 'company') return 'Client entreprise';
    if (roles.includes('client') || u.accountType === 'individual') return 'Client particulier';
    if (roles.includes('provider') || u.accountType === 'provider') return 'Prestataire';
    if (roles.includes('vendeur')) return 'Vendeur';
    return roles[0] ?? u.accountType ?? '—';
  };

  useEffect(() => {
    if (registeredMode) void loadRegistered();
  }, [registeredMode, loadRegistered]);

  // Les confirmations disparaissent après deux secondes (consigne).
  useEffect(() => {
    if (!createResult) return;
    const timer = window.setTimeout(() => setCreateResult(null), 2000);
    return () => window.clearTimeout(timer);
  }, [createResult]);

  useEffect(() => {
    void usersApi.roles().then((r) => setRoles(Array.isArray(r) ? r : [])).catch(() => setRoles([]));
  }, []);

  const resetCreate = () => {
    setForm({ email: '', firstName: '', lastName: '', phone: '', password: '', role: 'agent_call', fonction: 'Actionnaire' });
    setCreateStep(1);
    setCreateError('');
    setShowCreatePwd(false);
  };

  const goToStepTwo = () => {
    if (!form.firstName.trim() || !form.lastName.trim() || !form.email.trim()) {
      setCreateError('Renseignez le prénom, le nom et l’e-mail professionnel.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      setCreateError('Adresse e-mail invalide.');
      return;
    }
    if (form.password && (form.password.length < 10 || !/[A-Z]/.test(form.password) || !/[0-9]/.test(form.password))) {
      setCreateError('Le mot de passe provisoire doit contenir au moins 10 caractères, une majuscule et un chiffre.');
      return;
    }
    setCreateError('');
    setCreateStep(2);
  };

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (createStep !== 2) return;
    setCreateError('');
    try {
      const created = await usersApi.create({
        email: form.email.trim(),
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        ...(form.phone ? { phone: form.phone.trim() } : {}),
        ...(form.password ? { password: form.password } : {}),
        roles: [form.role],
        fonction: form.fonction,
      }) as { temporaryPassword?: string; emailStatus?: string };
      setCreating(false);
      setCreateResult({
        email: form.email.trim(),
        password: created.temporaryPassword ?? form.password,
        emailStatus: created.emailStatus ?? 'log',
      });
      resetCreate();
      void load();
    } catch (err) {
      setCreateError(err instanceof ApiError ? err.message : 'Création refusée.');
    }
  };

  const isPrincipalAdmin = (u: InternalUser) => u.publicId === me?.publicId || (u.roles ?? []).includes('admin');

  const openDetail = async (u: InternalUser) => {
    setDocPreview(null);
    setDocError('');
    try {
      const d = await usersApi.get(u.publicId);
      setDetail(d as InternalUser);
    } catch {
      setDetail(u);
    }
  };

  const openDocument = async (userPublicId: string, doc: UserDocument) => {
    setDocError('');
    try {
      const url = await usersApi.adminDocumentFileUrl(userPublicId, doc.publicId);
      setDocPreview({
        url,
        name: doc.originalName,
        mime: doc.originalName.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/*',
      });
    } catch (err) {
      setDocError(err instanceof ApiError ? err.message : 'Consultation du justificatif impossible.');
    }
  };

  const openEdit = (u: InternalUser) => {
    // Le compte de l'administrateur principal n'est pas modifiable depuis ce tableau.
    if (isPrincipalAdmin(u)) return;
    setEditing(u);
    setEditRoles(u.roles ?? []);
    setEditError('');
  };

  const saveRoles = async () => {
    if (!editing) return;
    setEditError('');
    try {
      await usersApi.assignRoles(editing.publicId, editRoles);
      setEditing(null);
      void load();
    } catch (err) {
      setEditError(err instanceof ApiError ? err.message : 'Modification refusée.');
    }
  };

  const changeStatus = async (status: 'suspended' | 'active') => {
    if (!suspending) return;
    if (!reason.trim()) {
      setStatusError('Un motif est requis pour suspendre ou réactiver un compte.');
      return;
    }
    setStatusError('');
    try {
      if (status === 'suspended') await usersApi.suspend(suspending.publicId, reason);
      else await usersApi.activate(suspending.publicId, reason);
      setSuspending(null);
      setReason('');
      await load();
    } catch (err) {
      setStatusError(err instanceof ApiError ? err.message : 'Changement de statut refusé.');
    }
  };

  const openReset = (u: InternalUser) => {
    setResetting(u);
    setResetPwd('');
    setResetConfirm('');
    setShowResetPwd(false);
    setResetResult('');
    setResetError('');
  };

  const submitReset = async () => {
    if (!resetting) return;
    setResetError('');
    setResetResult('');
    const password = resetPwd.trim();
    if (password.length < 10 || !/[A-Z]/.test(password) || !/[0-9]/.test(password)) {
      setResetError('Le nouveau mot de passe doit contenir au moins 10 caractères, une majuscule et un chiffre.');
      return;
    }
    if (password !== resetConfirm.trim()) {
      setResetError('Les deux saisies du mot de passe ne correspondent pas.');
      return;
    }
    setResetBusy(true);
    try {
      const res = await usersApi.resetPassword(resetting.publicId, password);
      setResetResult(res.password);
      setResetPwd('');
      setResetConfirm('');
      void load();
      if (registeredMode) void loadRegistered();
    } catch (err) {
      setResetError(err instanceof ApiError ? err.message : 'Réinitialisation refusée.');
    } finally {
      setResetBusy(false);
    }
  };

  const openTracking = async (u: InternalUser) => {
    setTracking(u);
    setTrackingData(null);
    setTrackingError('');
    setTrackingLoading(true);
    try {
      setTrackingData(await trackingApi.user(u.publicId));
    } catch (err) {
      setTrackingError(err instanceof ApiError ? err.message : 'Suivi indisponible.');
    } finally {
      setTrackingLoading(false);
    }
  };

  const removeUser = async () => {
    if (!deleting) return;
    setDeleteBusy(true);
    setDeleteError('');
    try {
      await usersApi.remove(deleting.publicId, deletePwd);
      setDeleting(null);
      setDeletePwd('');
      setShowDeletePwd(false);
      void load();
    } catch (err) {
      setDeleteError(err instanceof ApiError ? err.message : 'Suppression refusée.');
    } finally {
      setDeleteBusy(false);
    }
  };

  const submitTransfer = async () => {
    if (!transferring) return;
    if (!transferPassword) {
      setTransferError('Saisissez votre mot de passe pour confirmer le transfert.');
      return;
    }
    setTransferBusy(true);
    setTransferError('');
    try {
      await usersApi.transferAdmin(transferring.publicId, transferPassword, transferReason.trim() || undefined);
      window.alert(
        'Transfert effectué : les privilèges ont été transmis et vos sessions ont été fermées. Reconnexion nécessaire.',
      );
      window.location.href = '/login';
    } catch (err) {
      setTransferError(err instanceof ApiError ? err.message : 'Transfert refusé.');
    } finally {
      setTransferBusy(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const registeredTotalPages = Math.max(1, Math.ceil(registeredTotal / PAGE_SIZE));

  // Modales partagées entre la gestion des comptes internes et « Utilisateurs inscrits ».
  const userModals = (
    <>
      {/* Consultation — toutes les informations du compte, identifiant compris. */}
      <Modal open={detail !== null} title={`Détail — ${detail?.publicId ?? ''}`} onClose={() => setDetail(null)}>
        {detail ? (
          <div style={{ display: 'grid', gap: 8 }}>
            <p><strong>Référence :</strong> <span className="mono">{detail.publicId}</span></p>
            <p><strong>Nom et prénom :</strong> {`${detail.firstName ?? ''} ${detail.lastName ?? ''}`.trim() || detail.businessName || '—'}</p>
            <p><strong>Identifiant de connexion :</strong> <span className="mono">{detail.identifier || detail.email || detail.phone || '—'}</span></p>
            <p><strong>Type de compte :</strong> {registeredRoleLabel(detail)}</p>
            <p><strong>Statut :</strong> <Badge status={detail.status} /></p>
            <p><strong>E-mail :</strong> {detail.email ?? '—'}</p>
            <p><strong>Téléphone :</strong> {detail.phone ?? '—'}</p>
            <p><strong>Fonction :</strong> {detail.fonction ?? '—'}</p>
            <p><strong>Rôles :</strong> {(detail.roles ?? []).join(', ') || '—'}</p>
            <p><strong>Adresse :</strong> {detail.address ?? '—'}</p>
            <p><strong>Date d’inscription :</strong> {detail.createdAt ? formatDateTime(detail.createdAt) : '—'}</p>
            <p><strong>Dernière connexion :</strong> {detail.lastLogin ? formatDateTime(detail.lastLogin) : 'Jamais'}</p>
            {detail.birthDate ? <p><strong>Date de naissance :</strong> {detail.birthDate}</p> : null}
            {detail.age !== null && detail.age !== undefined ? <p><strong>Âge :</strong> {detail.age} ans</p> : null}
            {detail.avatarUrl ? (
              <img src={detail.avatarUrl} alt="Photo de profil" style={{ width: 72, height: 72, borderRadius: '50%', objectFit: 'cover' }} />
            ) : null}

            <div style={{ marginTop: 8 }}>
              <p style={{ marginBottom: 6 }}><strong>Justificatifs :</strong></p>
              {docError ? <Alert kind="error">{docError}</Alert> : null}
              {(detail.documents ?? []).length === 0 ? (
                <p style={{ fontSize: 13, color: 'var(--muted)' }}>Aucun justificatif déposé.</p>
              ) : (
                <ul style={{ display: 'grid', gap: 6, margin: 0, padding: 0, listStyle: 'none' }}>
                  {(detail.documents ?? []).map((doc) => (
                    <li key={doc.publicId} style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span style={{ fontSize: 13 }}>
                        {DOCUMENT_LABELS[doc.documentType] ?? doc.documentType}
                        {' · '}{DOCUMENT_STATUS[doc.status] ?? doc.status}
                      </span>
                      <Button variant="secondary" className="btn--sm" onClick={() => void openDocument(detail.publicId, doc)}>Consulter</Button>
                    </li>
                  ))}
                </ul>
              )}
              {docPreview ? (
                <div style={{ marginTop: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <small>{docPreview.name}</small>
                    <Button variant="ghost" className="btn--sm" onClick={() => setDocPreview(null)}>Fermer</Button>
                  </div>
                  {docPreview.mime === 'application/pdf' ? (
                    <iframe src={docPreview.url} title={docPreview.name} style={{ width: '100%', height: 360, border: '1px solid var(--line)', borderRadius: 8 }} />
                  ) : (
                    <img src={docPreview.url} alt={docPreview.name} style={{ maxWidth: '100%', borderRadius: 8 }} />
                  )}
                </div>
              ) : null}
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
              <Button variant="secondary" className="btn--sm" onClick={() => openReset(detail)}>Réinitialiser le mot de passe</Button>
              <Button variant="secondary" className="btn--sm" onClick={() => void openTracking(detail)}>Suivi</Button>
              {detail.accountType === 'internal' ? (
                <Button
                  variant="secondary"
                  className="btn--sm"
                  disabled={me?.publicId === detail.publicId}
                  onClick={() => {
                    setTransferring(detail);
                    setTransferPassword('');
                    setTransferReason('');
                    setTransferError('');
                    setShowTransferPwd(false);
                  }}
                >
                  Transférer le rôle d'administration
                </Button>
              ) : null}
            </div>
          </div>
        ) : null}
      </Modal>

      {/* Réinitialisation du mot de passe — saisie + confirmation, masquée par défaut. */}
      <Modal open={resetting !== null} title={`Réinitialiser le mot de passe — ${resetting?.publicId ?? ''}`} onClose={() => setResetting(null)}>
        {resetError ? <Alert kind="error">{resetError}</Alert> : null}
        {resetResult ? (
          <Alert kind="success">
            Mot de passe enregistré pour <strong>{resetting?.publicId}</strong>. L’utilisateur peut se connecter avec :{' '}
            <strong className="mono">{resetResult}</strong>
          </Alert>
        ) : null}
        <p className="card-note">Aucune donnée du compte n’est supprimée : le profil, l’historique et les documents sont conservés.</p>
        <div className="field">
          <label htmlFor="reset-password">Nouveau mot de passe *</label>
          <div className="pw-input-row">
            <input
              id="reset-password"
              type={showResetPwd ? 'text' : 'password'}
              value={resetPwd}
              autoComplete="new-password"
              onChange={(e) => setResetPwd(e.target.value)}
            />
            <button
              type="button"
              className="pw-visibility"
              title={showResetPwd ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
              aria-label={showResetPwd ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
              onClick={() => setShowResetPwd((v) => !v)}
            >
              {showResetPwd ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          </div>
          <span className="field__help">10 caractères minimum, au moins une majuscule et un chiffre.</span>
        </div>
        <div className="field">
          <label htmlFor="reset-password-confirm">Confirmer le mot de passe *</label>
          <input
            id="reset-password-confirm"
            type={showResetPwd ? 'text' : 'password'}
            value={resetConfirm}
            autoComplete="new-password"
            onChange={(e) => setResetConfirm(e.target.value)}
          />
        </div>
        <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
          <Button onClick={() => void submitReset()} disabled={resetBusy || !resetPwd.trim() || !resetConfirm.trim()}>
            {resetBusy ? 'Enregistrement…' : 'Enregistrer le nouveau mot de passe'}
          </Button>
          <Button variant="ghost" onClick={() => setResetting(null)}>Fermer</Button>
        </div>
      </Modal>

      {/* Suivi individuel — données de connexion et d’activité réelles. */}
      <Modal open={tracking !== null} title={`Suivi — ${tracking?.publicId ?? ''}`} onClose={() => setTracking(null)}>
        {trackingError ? <Alert kind="error">{trackingError}</Alert> : null}
        {trackingLoading ? <Spinner label="Chargement du suivi…" /> : null}
        {!trackingLoading && trackingData ? (
          <div style={{ display: 'grid', gap: 10 }}>
            <p><strong>{trackingData.name}</strong> · {trackingData.accountTypeLabel}</p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 8 }}>
              <div className="card" style={{ padding: 10 }}><small>Dernière connexion</small><div><strong>{trackingData.lastLogin ? formatDateTime(trackingData.lastLogin) : 'Jamais'}</strong></div></div>
              <div className="card" style={{ padding: 10 }}><small>Inactivité</small><div><strong>{trackingData.daysSinceLogin === null ? 'Aucune connexion' : `${trackingData.daysSinceLogin} jour(s)`}</strong></div></div>
              <div className="card" style={{ padding: 10 }}><small>Connexions (14 j)</small><div><strong>{trackingData.logins14}</strong></div></div>
              <div className="card" style={{ padding: 10 }}><small>Connexions (30 j)</small><div><strong>{trackingData.logins30}</strong></div></div>
              <div className="card" style={{ padding: 10 }}><small>Jours actifs (14 j)</small><div><strong>{trackingData.activeDays14}</strong></div></div>
              <div className="card" style={{ padding: 10 }}><small>Jours actifs (30 j)</small><div><strong>{trackingData.activeDays30}</strong></div></div>
            </div>
            <p style={{ fontSize: 13 }}>
              Seuil d’inactivité configuré : <strong>{trackingData.inactivityThresholdDays} jours</strong>{' '}
              {trackingData.isInactive ? <Badge status="suspended" /> : <Badge status="active" />}
            </p>
            <div>
              <strong>Périodes d’inactivité (30 jours)</strong>
              {trackingData.inactivityPeriods.length === 0 ? (
                <p style={{ fontSize: 13, color: 'var(--muted)' }}>Aucune période d’inactivité supérieure à 2 jours.</p>
              ) : (
                <ul style={{ margin: '6px 0 0 18px', fontSize: 13 }}>
                  {trackingData.inactivityPeriods.map((p) => (
                    <li key={`${p.from}-${p.to}`}>Du {p.from} au {p.to} — {p.days} jour(s)</li>
                  ))}
                </ul>
              )}
            </div>
            <div>
              <strong>Principales opérations récentes</strong>
              {trackingData.recentOperations.length === 0 ? (
                <p style={{ fontSize: 13, color: 'var(--muted)' }}>Aucune opération enregistrée.</p>
              ) : (
                <ul style={{ margin: '6px 0 0 18px', fontSize: 13, maxHeight: 180, overflow: 'auto' }}>
                  {trackingData.recentOperations.slice(0, 20).map((op, i) => (
                    <li key={i}>{op.action}{op.entityId ? ` — ${op.entityId}` : ''} — {formatDateTime(op.createdAt)}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        ) : null}
      </Modal>
    </>
  );

  if (registeredMode) {
    return (
      <>
        <PageHeader title="Utilisateurs inscrits" subtitle="Comptes réellement inscrits sur la plateforme (tous types).">
          <Button variant="secondary" onClick={() => openRegistered(false)}><ArrowLeft size={16} /> Retour</Button>
        </PageHeader>
        {registeredError ? <Alert kind="error">{registeredError}</Alert> : null}

        {/* Recherche + Réinitialiser + Type + Statut sur une seule ligne. */}
        <section className="card users-search-row" style={{ marginBottom: 16 }}>
          <div className="users-search-row__field">
            <Input label="Recherche" value={registeredSearchInput} onChange={setRegisteredSearchInput} placeholder="Nom, e-mail, téléphone…" />
          </div>
          <div className="users-search-row__actions">
            <Button variant="secondary" onClick={() => { setRegisteredSearchInput(''); setRegisteredSearch(''); setRegisteredTypeFilter(''); setRegisteredStatusFilter(''); setRegisteredPage(1); }}><RefreshCcw size={15} /> Réinitialiser</Button>
          </div>
          <div className="users-search-row__select">
            <Select
              label="Type"
              value={registeredTypeFilter}
              onChange={(v) => { setRegisteredTypeFilter(v); setRegisteredPage(1); }}
              options={[
                { value: 'individual', label: 'Client particulier' },
                { value: 'company', label: 'Client entreprise' },
                { value: 'vendeur', label: 'Vendeur' },
                { value: 'provider', label: 'Prestataire' },
              ]}
              allowEmpty
              emptyLabel="Tous les types"
            />
          </div>
          <div className="users-search-row__select">
            <Select
              label="Statut"
              value={registeredStatusFilter}
              onChange={(v) => { setRegisteredStatusFilter(v); setRegisteredPage(1); }}
              options={[
                { value: 'active', label: 'Actif' },
                { value: 'inactive', label: 'Inactif' },
              ]}
              allowEmpty
              emptyLabel="Tous les statuts"
            />
          </div>
        </section>

        {registeredLoading ? <Spinner label="Chargement des utilisateurs inscrits…" /> : null}
        {!registeredLoading && registeredUsers.length === 0 ? <Empty>Aucun utilisateur inscrit.</Empty> : null}
        {!registeredLoading && registeredUsers.length > 0 ? (
          <DataTable
            columns={[
              { key: 'ref', header: 'Référence' },
              { key: 'name', header: 'Nom et prénom' },
              { key: 'type', header: 'Type' },
              { key: 'created', header: "Date d'inscription" },
              { key: 'status', header: 'Statut' },
              { key: 'actions', header: 'Actions' },
            ]}
            rows={registeredUsers.map((u) => [
              <span className="mono">{u.publicId}</span>,
              `${u.firstName ?? ''} ${u.lastName ?? ''}`.trim() || u.businessName || '—',
              <span className="pill">{registeredRoleLabel(u)}</span>,
              u.createdAt ? formatDateTime(u.createdAt) : '—',
              <Badge status={u.status} />,
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <Button className="btn--sm users-action--view" title="Consulter" onClick={() => void openDetail(u)}><Eye size={14} /></Button>
                <Button className="btn--sm users-action--reset" title="Réinitialiser le mot de passe" onClick={() => openReset(u)}><KeyRound size={14} /></Button>
                <Button className="btn--sm users-action--track" title="Suivi" onClick={() => void openTracking(u)}><Activity size={14} /></Button>
              </div>,
            ])}
          />
        ) : null}
        {!registeredLoading && registeredUsers.length > 0 ? (
          <div style={{ display: 'flex', justifyContent: 'center', gap: 8, marginTop: 16, alignItems: 'center' }}>
            <Button variant="secondary" disabled={registeredPage <= 1} onClick={() => setRegisteredPage((p) => Math.max(1, p - 1))}>Précédent</Button>
            <span style={{ fontSize: 13, color: 'var(--c-text-muted)' }}>Page {registeredPage} / {registeredTotalPages} — {registeredTotal} compte(s)</span>
            <Button variant="secondary" disabled={registeredPage >= registeredTotalPages} onClick={() => setRegisteredPage((p) => Math.min(registeredTotalPages, p + 1))}>Suivant</Button>
          </div>
        ) : null}
        <div style={{ marginTop: 16 }}>
          <Button variant="secondary" onClick={() => openRegistered(false)}><ArrowLeft size={16} /> Retour</Button>
        </div>
        {userModals}
      </>
    );
  }

  return (
    <>
      <PageHeader title="Gestion des comptes" subtitle="Comptes internes : création, consultation, modification, activation/désactivation et suppression.">
        <Button variant="secondary" onClick={() => { openRegistered(true); setRegisteredPage(1); }}><Users size={16} /> Utilisateurs inscrits</Button>
        <Button onClick={() => setCreating(true)}><Plus size={16} /> Créer un compte</Button>
      </PageHeader>

      {error ? <Alert kind="error">{error}</Alert> : null}
      {statusError ? <Alert kind="warning">{statusError}</Alert> : null}
      {createResult ? (
        <Alert kind="success">
          Compte créé pour <strong>{createResult.email}</strong>. Mot de passe provisoire :{' '}
          <strong className="mono">{createResult.password}</strong> — à changer à la première connexion.
          {' '}E-mail d’activation : {createResult.emailStatus === 'sent' ? 'envoyé' : 'journalisé (SMTP non configuré)'}.
        </Alert>
      ) : null}

      {/* Recherche, bouton Rechercher et Réinitialiser sur une seule ligne. */}
      <section className="card users-search-row" style={{ marginBottom: 16 }}>
        <div className="users-search-row__field">
          <Input label="Recherche" value={searchInput} onChange={setSearchInput} placeholder="Nom, e-mail, téléphone…" />
        </div>
        <div className="users-search-row__select">
          <Select
            label="Rôle"
            value={roleFilter}
            onChange={(v) => { setRoleFilter(v); setPage(1); }}
            options={roles.map((r) => ({ value: r.code, label: r.label ?? r.code }))}
            allowEmpty
            emptyLabel="Tous les rôles"
          />
        </div>
        <div className="users-search-row__select">
          <Select
            label="Statut"
            value={statusFilter}
            onChange={(v) => { setStatusFilter(v); setPage(1); }}
            options={[
              { value: 'active', label: 'Actif' },
              { value: 'suspended', label: 'Suspendu' },
              { value: 'pending_verification', label: 'En attente de vérification' },
            ]}
            allowEmpty
            emptyLabel="Tous les statuts"
          />
        </div>
        <div className="users-search-row__actions">
          <Button className="users-search-row__primary" onClick={() => { setSearch(searchInput.trim()); setPage(1); }}><Search size={15} /> Rechercher</Button>
          <Button variant="secondary" onClick={() => { setSearchInput(''); setSearch(''); setRoleFilter(''); setStatusFilter(''); setPage(1); }}><RefreshCcw size={15} /> Réinitialiser</Button>
        </div>
      </section>

      {loading ? <Spinner label="Chargement des comptes…" /> : null}

      {!loading && users.length === 0 ? <Empty>Aucun compte à afficher.</Empty> : null}

      {!loading && users.length > 0 ? (
        <DataTable
          columns={[
            { key: 'name', header: 'Agent' },
            { key: 'email', header: 'E-mail' },
            { key: 'roles', header: 'Rôles' },
            { key: 'status', header: 'Statut' },
            { key: 'created', header: 'Créé le' },
            { key: 'actions', header: 'Actions' },
          ]}
          rows={users.map((u) => [
            `${u.firstName ?? ''} ${u.lastName ?? ''}`.trim() || '—',
            <span className="mono">{u.email}</span>,
            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
              {(u.roles ?? []).map((r) => <span key={r} className="pill">{r}</span>)}
            </div>,
            <Badge status={u.status} />,
            u.createdAt ? formatDateTime(u.createdAt) : '—',
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <Button variant="secondary" className="btn--sm" title="Consulter" onClick={() => void openDetail(u)}><Eye size={14} /></Button>
              <Button variant="secondary" className="btn--sm" title={isPrincipalAdmin(u) ? 'Compte administrateur protégé' : 'Modifier'} onClick={() => openEdit(u)} disabled={isPrincipalAdmin(u)}><Pencil size={14} /></Button>
              <Button variant="secondary" className="btn--sm" title={isPrincipalAdmin(u) ? 'Compte administrateur protégé' : 'Activer / Désactiver'} onClick={() => { setSuspending(u); setReason(''); setStatusError(''); }} disabled={isPrincipalAdmin(u)}><Power size={14} /></Button>
              <Button variant="danger" className="btn--sm" title={isPrincipalAdmin(u) ? 'Compte administrateur protégé' : 'Supprimer'} onClick={() => { setDeleting(u); setDeletePwd(''); setShowDeletePwd(false); setDeleteError(''); }} disabled={isPrincipalAdmin(u)}><Trash2 size={14} /></Button>
            </div>,
          ])}
        />
      ) : null}


      {/* Pagination */}
      {!loading && users.length > 0 ? (
        <div style={{ display: 'flex', justifyContent: 'center', gap: 8, marginTop: 16, alignItems: 'center' }}>
          <Button variant="secondary" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>Précédent</Button>
          <span style={{ fontSize: 13, color: 'var(--c-text-muted)' }}>Page {page} / {totalPages} — {total} compte(s)</span>
          <Button variant="secondary" disabled={page >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))}>Suivant</Button>
        </div>
      ) : null}

      {/* Create modal — formulaire en deux étapes */}
      <Modal
        open={creating}
        title={`Nouveau compte interne — Étape ${createStep}/2`}
        onClose={() => { setCreating(false); resetCreate(); }}
      >
        {createError ? <Alert kind="error">{createError}</Alert> : null}
        <ol className="create-steps" aria-label="Progression de la création">
          <li className={createStep === 1 ? 'is-active' : 'is-done'}>
            <button type="button" className="create-steps__btn" onClick={() => { setCreateStep(1); setCreateError(''); }}>
              <span>1</span>
              <div><strong>Informations personnelles</strong><small>Identité et coordonnées</small></div>
            </button>
          </li>
          <li className={createStep === 2 ? 'is-active' : ''}>
            <button type="button" className="create-steps__btn" onClick={() => { setCreateStep(2); setCreateError(''); }}>
              <span>2</span>
              <div><strong>Accès et fonction</strong><small>Rôle et récapitulatif</small></div>
            </button>
          </li>
        </ol>

        <form onSubmit={create}>
          {createStep === 1 ? (
            <div className="create-step-panel">
              <div className="create-grid">
                <Input label="Prénom" value={form.firstName} onChange={(v) => setForm({ ...form, firstName: v })} required />
                <Input label="Nom" value={form.lastName} onChange={(v) => setForm({ ...form, lastName: v })} required />
              </div>
              <Input label="E-mail professionnel" type="email" value={form.email} onChange={(v) => setForm({ ...form, email: v })} required placeholder="prenom.nom@allbusiness.cg" />
              <Input label="Téléphone (optionnel)" value={form.phone} onChange={(v) => setForm({ ...form, phone: v })} placeholder="+242 06 000 00 00" />
              <div className="field">
                <label htmlFor="create-password">Mot de passe provisoire (facultatif)</label>
                <div className="pw-input-row">
                  <input
                    id="create-password"
                    type={showCreatePwd ? 'text' : 'password'}
                    value={form.password}
                    autoComplete="new-password"
                    placeholder="Laisser vide : généré et envoyé par e-mail"
                    onChange={(e) => setForm({ ...form, password: e.target.value })}
                  />
                  <button
                    type="button"
                    className="pw-visibility"
                    title={showCreatePwd ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                    aria-label={showCreatePwd ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                    onClick={() => setShowCreatePwd((v) => !v)}
                  >
                    {showCreatePwd ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </div>
                <span className="field__help">Provisoire : l’utilisateur doit le remplacer à sa première connexion. Laissez vide pour le générer.</span>
              </div>
              <div className="create-actions">
                <Button variant="ghost" onClick={() => { setCreating(false); resetCreate(); }}>Annuler</Button>
                <Button onClick={goToStepTwo}>Suivant</Button>
              </div>
            </div>
          ) : (
            <div className="create-step-panel">
              <div className="create-grid">
                <Select
                  label="Fonction"
                  value={form.fonction as any}
                  onChange={(v) => setForm({ ...form, fonction: v })}
                  options={[
                    { value: 'Actionnaire', label: 'Actionnaire' },
                    { value: 'Représentant', label: 'Représentant' },
                    { value: 'Travailleur', label: 'Travailleur' },
                    { value: 'PDG', label: 'PDG' },
                  ]}
                />
                <Select
                  label="Rôle applicatif"
                  value={form.role as any}
                  onChange={(v) => setForm({ ...form, role: v })}
                  options={CREATABLE_ROLES}
                />
              </div>
              <div className="create-recap">
                <h3>Récapitulatif</h3>
                <dl>
                  <div><dt>Identité</dt><dd>{form.firstName} {form.lastName}</dd></div>
                  <div><dt>E-mail</dt><dd>{form.email}</dd></div>
                  <div><dt>Téléphone</dt><dd>{form.phone || '—'}</dd></div>
                  <div><dt>Fonction</dt><dd>{form.fonction}</dd></div>
                  <div><dt>Rôle</dt><dd>{roles.find((r) => r.code === form.role)?.label ?? form.role}</dd></div>
                </dl>
              </div>
              <div className="create-actions">
                <Button variant="ghost" onClick={() => { setCreateStep(1); setCreateError(''); }}>Retour</Button>
                <span className="create-actions__spacer" />
                <Button variant="ghost" onClick={() => { setCreating(false); resetCreate(); }}>Annuler</Button>
                <Button type="submit" disabled={!form.email}>Créer le compte</Button>
              </div>
            </div>
          )}
        </form>
      </Modal>

      {/* Edit roles modal */}
      <Modal open={editing !== null} title={`Modifier les rôles — ${editing?.email ?? ''}`} onClose={() => setEditing(null)}>
        {editError ? <Alert kind="error">{editError}</Alert> : null}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 300, overflow: 'auto' }}>
          {roles.map((r) => (
            <label key={r.code} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input
                type="checkbox"
                checked={editRoles.includes(r.code)}
                onChange={(e) => {
                  if (e.target.checked) setEditRoles((prev) => [...prev, r.code]);
                  else setEditRoles((prev) => prev.filter((x) => x !== r.code));
                }}
              />
              {r.label ?? r.code}
            </label>
          ))}
        </div>
        <div style={{ marginTop: 12, display: 'flex', gap: 8 }}>
          <Button onClick={() => void saveRoles()}>Enregistrer</Button>
          <Button variant="ghost" onClick={() => setEditing(null)}>Annuler</Button>
        </div>
      </Modal>

      {/* Status modal */}
      <Modal open={suspending !== null} title={`Statut du compte ${suspending?.email ?? ''}`} onClose={() => setSuspending(null)}>
        <Input label="Motif (tracé dans l'audit)" value={reason} onChange={setReason} required />
        <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
          <Button variant="danger" onClick={() => void changeStatus('suspended')}>Suspendre</Button>
          <Button onClick={() => void changeStatus('active')}>Réactiver</Button>
        </div>
      </Modal>

      {/* Delete modal — confirmation par mot de passe, visible à la demande */}
      <Modal open={deleting !== null} title={`Supprimer — ${deleting?.email ?? ''}`} onClose={() => { setDeleting(null); setShowDeletePwd(false); }}>
        {deleteError ? <Alert kind="error">{deleteError}</Alert> : null}
        <p className="card-note">Cette action est définitive. Saisissez le mot de passe de votre compte administrateur pour confirmer.</p>
        <div className="field">
          <label htmlFor="delete-password">Mot de passe administrateur *</label>
          <div className="pw-input-row">
            <input
              id="delete-password"
              type={showDeletePwd ? 'text' : 'password'}
              value={deletePwd}
              required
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
          <Button variant="danger" onClick={() => void removeUser()} disabled={deleteBusy || !deletePwd}>Supprimer définitivement</Button>
          <Button variant="ghost" onClick={() => { setDeleting(null); setShowDeletePwd(false); }}>Annuler</Button>
        </div>
      </Modal>

      {/* Transfert du rôle administrateur principal — confirmation par mot de passe. */}
      <Modal
        open={transferring !== null}
        title={`Transférer le rôle administrateur — ${transferring?.email ?? ''}`}
        onClose={() => setTransferring(null)}
      >
        {transferError ? <Alert kind="error">{transferError}</Alert> : null}
        <p className="card-note">
          <strong>{transferring?.firstName} {transferring?.lastName}</strong> deviendra administrateur principal.
          Vous perdrez immédiatement vos privilèges d’administration et toutes vos sessions seront fermées.
          La plateforme conservera toujours un administrateur actif.
        </p>
        <Input label="Motif du transfert (facultatif)" value={transferReason} onChange={setTransferReason} />
        <div className="field">
          <label htmlFor="transfer-password">Votre mot de passe administrateur *</label>
          <div className="pw-input-row">
            <input
              id="transfer-password"
              type={showTransferPwd ? 'text' : 'password'}
              value={transferPassword}
              autoComplete="current-password"
              onChange={(e) => setTransferPassword(e.target.value)}
            />
            <button
              type="button"
              className="pw-visibility"
              title={showTransferPwd ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
              aria-label={showTransferPwd ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
              onClick={() => setShowTransferPwd((v) => !v)}
            >
              {showTransferPwd ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
          <Button variant="danger" onClick={() => void submitTransfer()} disabled={transferBusy || !transferPassword}>
            {transferBusy ? 'Transfert…' : 'Confirmer le transfert'}
          </Button>
          <Button variant="ghost" onClick={() => setTransferring(null)}>Annuler</Button>
        </div>
      </Modal>
    </>
  );
}
