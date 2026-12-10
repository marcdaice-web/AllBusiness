// Demandes et dossiers à valider — responsable des opérations.
// Liste filtrable, profil client et dossier organisé en sections : client,
// demande, documents, vérification KYC, observations, signatures, traitement
// et historique chronologique. Décisions réelles sur le circuit existant.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAutoDismiss } from '../../common/hooks/useAutoDismiss';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  CheckCircle2,
  Download,
  FileSignature,
  FileText,
  MessageSquare,
  Paperclip,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  Undo2,
  User,
  XCircle,
} from 'lucide-react';
import { ApiError } from '../../api/client';
import {
  kycApi,
  requestsApi,
  supportApi,
  type KycCase,
  type KycCaseDetail,
  type RequestDetail,
  type RequestItem,
  type RequestWorkflow,
} from '../../api/endpoints';
import { useAuth } from '../../auth/AuthContext';
import { formatDate, formatDateTime, formatFcfa, statusLabel } from '../../common/format';
import { AgentEmpty, AgentNoResult, AgentPageHead, AgentSpinner, StatusPill, clientDisplayName } from '../agent-centre-appel/agent-ui';

type Decision = 'validate' | 'reject' | 'return' | 'complement';

const ACTION_LABELS: Record<string, string> = {
  transmit: 'Transmis',
  validate: 'Validé',
  reject: 'Rejeté',
  return: 'Retourné pour correction',
};

const DECISION_LABELS: Record<Decision, string> = {
  validate: 'Valider le dossier',
  reject: 'Rejeter le dossier',
  return: 'Retourner à l’agent',
  complement: 'Envoyer le complément',
};

const KYC_STATUS_LABELS: Record<string, string> = {
  pending: 'En attente d’examen',
  in_review: 'En cours de vérification',
  approved: 'Vérifié et approuvé',
  rejected: 'Rejeté',
  expired: 'Expiré',
};

const DOC_LABELS: Record<string, string> = {
  identity_document: 'Pièce d’identité (carte nationale ou passeport)',
  identity_document_recto: 'Pièce d’identité — recto (carte nationale ou passeport)',
  identity_document_verso: 'Pièce d’identité — verso (carte nationale ou passeport)',
  proof_of_address: 'Justificatif de domicile',
  business_registry: 'Registre du commerce (RCCM)',
  tax_certificate: 'Attestation fiscale (NIU)',
};

function asList<T>(res: { items: T[] } | T[] | null): T[] {
  if (!res) return [];
  return Array.isArray(res) ? res : res.items ?? [];
}

function clientOf(row: {
  clientFirstName?: string | null;
  clientLastName?: string | null;
  clientAccountType?: string | null;
}): string {
  return clientDisplayName({
    clientFirstName: row.clientFirstName,
    clientLastName: row.clientLastName,
    clientAccountType: row.clientAccountType,
  });
}

export function OpsDossiersPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [requests, setRequests] = useState<RequestItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useAutoDismiss(error, setError);
  const [notice, setNotice] = useState('');
  useAutoDismiss(notice, setNotice);

  const [searchInput, setSearchInput] = useState('');
  const [statusInput, setStatusInput] = useState('');
  const [sectorInput, setSectorInput] = useState('');
  const [periodInput, setPeriodInput] = useState('all');
  const [applied, setApplied] = useState({ search: '', status: '', sector: '', period: 'all' });

  const [active, setActive] = useState<RequestDetail | null>(null);
  const [workflow, setWorkflow] = useState<RequestWorkflow | null>(null);
  const [kycCase, setKycCase] = useState<KycCaseDetail | null>(null);
  const [kycLooked, setKycLooked] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [profile, setProfile] = useState<RequestDetail | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [decision, setDecision] = useState<Decision | null>(null);
  const [decisionNote, setDecisionNote] = useState('');
  const [contactOpen, setContactOpen] = useState<RequestDetail | null>(null);
  const [contactBody, setContactBody] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setRequests(asList(await requestsApi.list({ page: 1, pageSize: 100 })));
      setError('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Liste des demandes indisponible.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const loadKyc = useCallback(async (clientPublicId?: string | null) => {
    setKycCase(null);
    setKycLooked(false);
    if (!clientPublicId) {
      setKycLooked(true);
      return;
    }
    try {
      const queue = asList(await kycApi.queue({ page: 1, pageSize: 100 }));
      const match: KycCase | undefined = queue.find(
        (row) => (row.userPublicId ?? row.user_public_id) === clientPublicId,
      );
      if (match) {
        const publicId = match.publicId ?? match.public_id ?? '';
        if (publicId) setKycCase(await kycApi.case(publicId));
      }
    } catch {
      /* la vérification KYC reste signalée comme non consultable */
    } finally {
      setKycLooked(true);
    }
  }, []);

  const openDossier = useCallback(async (publicId: string) => {
    setDetailLoading(true);
    setError('');
    setNotice('');
    try {
      const [detail, flow] = await Promise.all([
        requestsApi.get(publicId),
        requestsApi.getWorkflow(publicId).catch(() => null),
      ]);
      setActive(detail);
      setWorkflow(flow);
      void loadKyc(detail.clientPublicId);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Dossier indisponible.');
    } finally {
      setDetailLoading(false);
    }
  }, [loadKyc]);

  const openProfile = useCallback(async (publicId: string) => {
    setProfileLoading(true);
    setError('');
    try {
      const detail = await requestsApi.get(publicId);
      setProfile(detail);
      void loadKyc(detail.clientPublicId);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Profil client indisponible.');
    } finally {
      setProfileLoading(false);
    }
  }, [loadKyc]);

  useEffect(() => {
    const target = params.get('dossier');
    if (target) {
      void openDossier(target);
      const next = new URLSearchParams(params);
      next.delete('dossier');
      setParams(next, { replace: true });
    }
  }, [params, setParams, openDossier]);

  const sectors = useMemo(
    () => Array.from(new Set(requests.map((r) => r.categoryName).filter(Boolean))) as string[],
    [requests],
  );

  const filtered = useMemo(() => {
    const term = applied.search.trim().toLowerCase();
    const cutoff = applied.period === 'all'
      ? null
      : (() => { const d = new Date(); d.setDate(d.getDate() - Number(applied.period)); return d; })();
    return requests.filter((r) => {
      if (applied.status && r.status !== applied.status) return false;
      if (applied.sector && r.categoryName !== applied.sector) return false;
      if (cutoff && r.createdAt && new Date(r.createdAt) < cutoff) return false;
      if (!term) return true;
      return [r.reference, r.title, r.clientFirstName, r.clientLastName, r.categoryName, r.location]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(term));
    });
  }, [requests, applied]);

  const reset = () => {
    setSearchInput(''); setStatusInput(''); setSectorInput(''); setPeriodInput('all');
    setApplied({ search: '', status: '', sector: '', period: 'all' });
  };

  const submitDecision = async () => {
    if (!active || !decision || !workflow) return;
    if ((decision === 'reject' || decision === 'return' || decision === 'complement') && decisionNote.trim().length < 5) {
      setError('Un motif de 5 caractères minimum est obligatoire.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const note = decision === 'complement'
        ? `Complément demandé au client : ${decisionNote.trim()}`
        : decisionNote.trim();
      await requestsApi.submitWorkflow(active.publicId, {
        stage: 'ops_review',
        action: decision === 'validate' ? 'validate' : decision === 'reject' ? 'reject' : 'return',
        ...(note ? { note } : {}),
        ...(decision === 'validate'
          ? { signatureName: `${user?.firstName ?? ''} ${user?.lastName ?? ''}`.trim() || 'Responsable des opérations' }
          : {}),
      });
      setNotice(
        decision === 'validate'
          ? 'Dossier validé et transmis au responsable financier.'
          : decision === 'return'
            ? 'Dossier retourné à l’agent pour correction.'
            : decision === 'complement'
              ? 'Complément demandé : le dossier revient à l’agent, qui contacte le client.'
              : 'Dossier rejeté. Le client reçoit le motif.',
      );
      const validated = decision === 'validate';
      setDecision(null);
      setDecisionNote('');
      setActive(null);
      setWorkflow(null);
      setKycCase(null);
      await load();
      // Après validation, le dossier se poursuit dans « Gestion des
      // prestataires », rubrique « Demandes à attribuer ».
      if (validated) {
        navigate('/espace-operations/prestataires?tab=attribuer');
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Décision impossible.');
    } finally {
      setBusy(false);
    }
  };

  const contactClient = async () => {
    if (!contactOpen || contactBody.trim().length < 5) {
      setError('Rédigez un message de 5 caractères minimum.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await supportApi.createConversation({
        subject: `Demande ${contactOpen.reference} · ${contactOpen.title}`,
        requestPublicId: contactOpen.publicId,
        initialMessage: contactBody.trim(),
        includeSupportAgent: true,
      });
      setNotice(`Message envoyé au client concernant la demande ${contactOpen.reference}.`);
      setContactOpen(null);
      setContactBody('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Message impossible à envoyer.');
    } finally {
      setBusy(false);
    }
  };

  const canDecide = workflow?.nextStage === 'ops_review' && !workflow.rejected;
  const observations = (workflow?.steps ?? []).filter((step) => step.note);
  const signatures = (workflow?.steps ?? []).filter((step) => step.signatureName);
  const agentSignature = signatures.find((step) => /agent/i.test(`${step.stage} ${step.stageLabel}`)) ?? null;
  const clientRequests = (clientPublicId?: string | null) =>
    requests.filter((row) => row.clientPublicId === clientPublicId);

  const renderSections = (detail: RequestDetail, compact = false) => (
    <>
      <div className="ops-meta">
        <div><span>Statut</span><StatusPill status={detail.status} label={statusLabel('request', detail.status)} /></div>
        <div><span>Secteur</span><strong>{detail.categoryName || '—'}</strong></div>
        <div><span>Localisation</span><strong>{detail.location || '—'}</strong></div>
        <div><span>Budget indicatif</span><strong>{formatFcfa(detail.budgetFcfa)}</strong></div>
        <div><span>Début souhaité</span><strong>{formatDate(detail.desiredStartDate)}</strong></div>
        <div><span>Fin souhaitée</span><strong>{formatDate(detail.desiredEndDate)}</strong></div>
        <div><span>Téléphone</span><strong>{detail.contactPhone || '—'}</strong></div>
        <div><span>Agent en charge</span><strong>{detail.agentName || '—'}</strong></div>
        <div>
          <span>Signature de l’agent</span>
          <strong>{agentSignature ? `${agentSignature.signatureName} (${agentSignature.signatureImage ? 'électronique' : 'nom et prénom'})` : '—'}</strong>
        </div>
      </div>

      {!compact ? (
        <>
          <h3><FileText size={14} /> Détails et description de la demande</h3>
          <p className="ops-description">{detail.description}</p>
          {detail.constraintsText ? (<><h3>Contraintes</h3><p className="ops-description">{detail.constraintsText}</p></>) : null}
        </>
      ) : null}
    </>
  );

  return (
    <>
      <AgentPageHead title="Demandes et dossiers" />

      {error ? <div className="cp-alert cp-alert--error">{error}</div> : null}
      {notice ? <div className="cp-alert cp-alert--success">{notice}</div> : null}

      <div className="ops-filters">
        <div className="ops-filters__row">
        <label className="cp-field ops-filter-search">
          <span>Recherche</span>
          <input
            className="cp-input"
            placeholder="Référence, client, objet, secteur…"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') setApplied((a) => ({ ...a, search: searchInput })); }}
          />
        </label>
        <label className="cp-field">
          <span>Statut</span>
          <select className="cp-select" value={statusInput} onChange={(e) => { setStatusInput(e.target.value); setApplied((a) => ({ ...a, status: e.target.value })); }}>
            <option value="">Tous les statuts</option>
            <option value="submitted">Soumise</option>
            <option value="in_review">En examen</option>
            <option value="assigned">Transmise aux opérations</option>
            <option value="mission_created">Validée — mission à attribuer</option>
            <option value="closed">Fermée</option>
            <option value="cancelled">Annulée</option>
          </select>
        </label>
        <label className="cp-field">
          <span>Secteur</span>
          <select className="cp-select" value={sectorInput} onChange={(e) => { setSectorInput(e.target.value); setApplied((a) => ({ ...a, sector: e.target.value })); }}>
            <option value="">Tous les secteurs</option>
            {sectors.map((sector) => <option key={sector} value={sector}>{sector}</option>)}
          </select>
        </label>
        <label className="cp-field">
          <span>Période</span>
          <select className="cp-select" value={periodInput} onChange={(e) => { setPeriodInput(e.target.value); setApplied((a) => ({ ...a, period: e.target.value })); }}>
            <option value="all">Toutes les périodes</option>
            <option value="7">7 derniers jours</option>
            <option value="30">30 derniers jours</option>
            <option value="90">90 derniers jours</option>
          </select>
        </label>
        </div>
        <div className="ops-filters__actions">
          <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" onClick={() => setApplied((a) => ({ ...a, search: searchInput }))}>
            <Search size={14} /> Rechercher
          </button>
          <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={reset}>
            <RotateCcw size={14} /> Réinitialiser
          </button>
          <span className="cp-hint">{filtered.length} dossier(s)</span>
        </div>
      </div>

      {loading ? <AgentSpinner label="Chargement des dossiers…" /> : null}
      {!loading && requests.length === 0 ? <AgentEmpty title="Aucun dossier reçu" hint="Les demandes qualifiées apparaîtront ici." /> : null}
      {!loading && requests.length > 0 && filtered.length === 0 ? <AgentNoResult /> : null}

      {!loading && filtered.length > 0 ? (
        <div className="cp-table-wrap">
          <table className="cp-table ops-table">
            <thead>
              <tr>
                <th>Client</th>
                <th>Demande</th>
                <th>Secteur</th>
                <th>Contact</th>
                <th>Budget</th>
                <th>Date</th>
                <th>Statut</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((request) => (
                <tr key={request.publicId}>
                  <td data-label="Client">
                    <strong>{clientOf(request)}</strong>
                    <div className="cp-hint">{request.clientAccountType === 'company' || request.clientAccountType === 'client_company' ? 'Entreprise' : 'Particulier'} · {request.clientPublicId || '—'}</div>
                  </td>
                  <td data-label="Demande">
                    <strong>{request.reference}</strong>
                    <div className="cp-hint">{request.title}</div>
                  </td>
                  <td data-label="Secteur">{request.categoryName || '—'}</td>
                  <td data-label="Contact">{request.contactPhone || request.location || '—'}</td>
                  <td data-label="Budget">{formatFcfa(request.budgetFcfa)}</td>
                  <td data-label="Date">{formatDate(request.createdAt)}</td>
                  <td data-label="Statut"><StatusPill status={request.status} label={statusLabel('request', request.status)} /></td>
                  <td data-label="Actions" className="ops-table__actions">
                    <div className="ops-actions-wrap">
                      <button type="button" className="cp-btn cp-btn--profil cp-btn--sm" onClick={() => void openProfile(request.publicId)}>
                        <User size={14} /> Profil
                      </button>
                      <button type="button" className="cp-btn cp-btn--dossier cp-btn--sm" onClick={() => void openDossier(request.publicId)}>
                        <FileText size={14} /> Dossier
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {detailLoading || profileLoading ? <AgentSpinner label="Ouverture du dossier…" /> : null}

      {profile ? (
        <div className="cp-modal-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) setProfile(null); }}>
          <section className="cp-modal" role="dialog" aria-modal="true" aria-label="Profil du client">
            <header className="cp-modal__head">
              <div>
                <h2><User size={17} /> {clientOf(profile)}</h2>
                <small>{profile.clientAccountType === 'company' || profile.clientAccountType === 'client_company' ? 'Compte entreprise' : 'Compte particulier'} · {profile.clientPublicId || '—'}</small>
              </div>
              <button type="button" className="cp-modal__close" onClick={() => setProfile(null)} aria-label="Fermer">✕</button>
            </header>
            <div className="cp-modal__body">
              <div className="ops-meta">
                <div><span>Identité</span><strong>{clientOf(profile)}</strong></div>
                <div><span>Type de compte</span><strong>{profile.clientAccountType === 'company' || profile.clientAccountType === 'client_company' ? 'Entreprise' : 'Particulier'}</strong></div>
                <div><span>Identifiant client</span><strong>{profile.clientPublicId || '—'}</strong></div>
                <div><span>Téléphone</span><strong>{profile.contactPhone || '—'}</strong></div>
                <div><span>Localisation</span><strong>{profile.location || '—'}</strong></div>
                <div><span>Agent en charge</span><strong>{profile.agentName || '—'}</strong></div>
                <div><span>Demandes déposées</span><strong>{clientRequests(profile.clientPublicId).length}</strong></div>
                <div>
                  <span>Vérification KYC</span>
                  <strong>{kycCase ? (KYC_STATUS_LABELS[kycCase.status] ?? kycCase.status) : kycLooked ? 'Aucun dossier KYC' : 'Chargement…'}</strong>
                </div>
              </div>
              <h3>Historique des demandes du client</h3>
              {clientRequests(profile.clientPublicId).length === 0 ? <p className="cp-hint">Aucune demande enregistrée.</p> : (
                <ul className="ops-history">
                  {clientRequests(profile.clientPublicId).slice(0, 6).map((row) => (
                    <li key={row.publicId}>
                      <strong>{row.reference} · {row.title}</strong>
                      <small>{formatDate(row.createdAt)} · {statusLabel('request', row.status)}</small>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <footer className="cp-modal__foot">
              <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => setProfile(null)}>Fermer</button>
              <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" onClick={() => { setContactOpen(profile); setContactBody(''); setProfile(null); }}>
                <MessageSquare size={14} /> Contacter le client
              </button>
              <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" onClick={() => { const id = profile.publicId; setProfile(null); void openDossier(id); }}>
                <FileText size={14} /> Ouvrir le dossier
              </button>
            </footer>
          </section>
        </div>
      ) : null}

      {active ? (
        <div className="cp-modal-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) { setActive(null); setDecision(null); } }}>
          <section className="cp-modal cp-modal--lg ops-dossier-modal" role="dialog" aria-modal="true" aria-label="Dossier client">
            <header className="cp-modal__head">
              <div>
                <h2>{active.title}</h2>
                <small>{active.reference} · {clientOf(active)}</small>
              </div>
              <button type="button" className="cp-modal__close" onClick={() => { setActive(null); setDecision(null); }} aria-label="Fermer">✕</button>
            </header>
            <div className="cp-modal__body ops-dossier-body">
              <div className="ops-dossier-grid">
                <div className="ops-dossier-main">
                  <h3><User size={14} /> Informations du client</h3>
                  {renderSections(active, true)}

                  <h3><FileText size={14} /> Détails et description de la demande</h3>
                  <div className="ops-description-block">
                    <p>{active.description}</p>
                    {active.constraintsText ? (<><h4 className="ops-subtitle">Contraintes particulières</h4><p>{active.constraintsText}</p></>) : null}
                  </div>

                  <h3><Paperclip size={14} /> Documents transmis</h3>
                  {(active.attachments ?? []).length === 0 ? (
                    <p className="cp-hint">Aucune pièce jointe au dossier.</p>
                  ) : (
                    <ul className="ops-docs ops-docs--grid">
                      {(active.attachments ?? []).map((doc) => (
                        <li key={doc.publicId}>
                          <FileText size={15} />
                          <span>{doc.originalName}</span>
                          <small>{formatDate(doc.createdAt)}</small>
                          <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => void requestsApi.downloadAttachment(active.publicId, doc.publicId, doc.originalName)}>
                            <Download size={14} /> Ouvrir
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}

                  <h3><ShieldCheck size={14} /> Vérification KYC effectuée par l’agent</h3>
                  {!kycLooked ? <p className="cp-hint">Chargement de la vérification KYC…</p> : !kycCase ? (
                    <div className="cp-alert cp-alert--info">Aucun dossier KYC n’est rattaché à ce client. L’agent doit le lui signaler avant validation.</div>
                  ) : (
                    <div className="ops-kyc">
                      <div className="ops-kyc__head">
                        <span className={`cp-badge cp-badge--${kycCase.status === 'approved' ? 'success' : kycCase.status === 'rejected' ? 'danger' : 'warning'}`}>
                          {KYC_STATUS_LABELS[kycCase.status] ?? kycCase.status}
                        </span>
                        <span className="cp-hint">Dossier {kycCase.publicId?.slice(0, 12) || '—'} · version {kycCase.currentVersion ?? kycCase.current_version ?? '—'}</span>
                      </div>
                      {kycCase.decisionReason ?? kycCase.decision_reason ? (
                        <p className="ops-description"><strong>Motif de la décision :</strong> {kycCase.decisionReason ?? kycCase.decision_reason}</p>
                      ) : null}
                      <h4 className="ops-subtitle">Documents examinés</h4>
                      {(kycCase.documents ?? []).length === 0 ? <p className="cp-hint">Aucune pièce examinée.</p> : (
                        <ul className="ops-docs">
                          {(kycCase.documents ?? []).map((doc) => (
                            <li key={doc.id}>
                              <FileText size={15} />
                              <span>{DOC_LABELS[doc.document_type] ?? doc.document_type}</span>
                              <small>{doc.status === 'validated' ? 'Validé' : doc.status === 'rejected' ? 'Rejeté' : 'En attente'} · {formatDate(doc.submitted_at)}</small>
                              {doc.file_public_id ? (
                                <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => void kycApi.downloadFile(String(doc.file_public_id), doc.original_name || 'document-kyc')}>
                                  <Download size={14} /> Consulter
                                </button>
                              ) : null}
                            </li>
                          ))}
                        </ul>
                      )}
                      {(kycCase.observations ?? []).length > 0 ? (
                        <>
                          <h4 className="ops-subtitle">Observations de vérification</h4>
                          <ul className="ops-history">
                            {(kycCase.observations ?? []).map((observation) => (
                              <li key={observation.id}>
                                <strong>Observation</strong>
                                <small>{formatDateTime(observation.created_at)}</small>
                                <p>{observation.note}</p>
                              </li>
                            ))}
                          </ul>
                        </>
                      ) : null}
                      {agentSignature ? (
                        <p className="ops-description">
                          <strong>Signature de l’agent :</strong> {agentSignature.signatureName}
                          {agentSignature.signatureImage ? (
                            <img src={agentSignature.signatureImage} alt={`Signature de ${agentSignature.signatureName}`} className="ops-signature-img" />
                          ) : ' — matérialisée par le nom et prénom.'}
                        </p>
                      ) : null}
                    </div>
                  )}

                  <h3><MessageSquare size={14} /> Motifs et observations</h3>
                  {observations.length === 0 && !active.constraintsText ? (
                    <p className="cp-hint">Aucun motif ni observation enregistré.</p>
                  ) : (
                    <ul className="ops-history">
                      {observations.map((step, index) => (
                        <li key={`${step.stage}-${index}`}>
                          <strong>{step.stageLabel}</strong>
                          <small>{step.actorName || step.actorPublicId} · {formatDateTime(step.createdAt)}</small>
                          <p>{step.note}</p>
                        </li>
                      ))}
                    </ul>
                  )}


                </div>

                <aside className="ops-dossier-side">
                  <h3>Traitement du dossier</h3>
                  <div className="ops-meta ops-meta--stacked">
                    <div><span>Circuit</span><strong>{workflow?.rejected ? 'Rejeté' : workflow?.nextStageLabel ?? 'Circuit terminé'}</strong></div>
                    <div><span>Agent responsable</span><strong>{active.agentName || '—'}</strong></div>
                    <div><span>Dernière mise à jour</span><strong>{formatDateTime(active.updatedAt || active.createdAt)}</strong></div>
                  </div>

                  {workflow?.rejected ? (
                    <span className="cp-badge cp-badge--danger">Rejeté</span>
                  ) : null}

                  {agentSignature?.signatureImage ? (
                    <div className="agent-signature-proof">
                      <h3><FileSignature size={15} /> Signature de l’agent</h3>
                      <p className="agent-signature-proof__name">{agentSignature.signatureName ?? agentSignature.actorName ?? 'Agent'}</p>
                      <img src={agentSignature.signatureImage} alt="Signature électronique de l’agent" />
                      <small>{agentSignature.actorName ?? agentSignature.actorPublicId} · {formatDateTime(agentSignature.createdAt)}</small>
                    </div>
                  ) : agentSignature ? (
                    <p className="cp-hint">Signature nominative enregistrée le {formatDateTime(agentSignature.createdAt)} · {agentSignature.signatureName}.</p>
                  ) : (
                    <p className="cp-hint">Aucune signature de l’agent n’est encore enregistrée.</p>
                  )}

                  {!canDecide ? (
                    <div className={`cp-alert ${workflow?.rejected ? 'cp-alert--error' : 'cp-alert--info'}`}>
                      {workflow?.rejected
                        ? 'Ce dossier a été rejeté. Aucune nouvelle transmission.'
                        : workflow?.nextStage === 'finance_review'
                          ? 'Dossier déjà transmis au responsable financier.'
                          : 'Ce dossier n’attend pas de décision des opérations.'}
                    </div>
                  ) : (
                    <div className="ops-decisions">
                      <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" onClick={() => { setDecision('validate'); setDecisionNote(''); }}>
                        <CheckCircle2 size={14} /> Valider
                      </button>
                      <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" onClick={() => { setDecision('complement'); setDecisionNote(''); }}>
                        <MessageSquare size={14} /> Demander un complément
                      </button>
                      <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => { setDecision('return'); setDecisionNote(''); }}>
                        <Undo2 size={14} /> Retourner à l’agent
                      </button>
                      <button type="button" className="cp-btn cp-btn--danger cp-btn--sm" onClick={() => { setDecision('reject'); setDecisionNote(''); }}>
                        <XCircle size={14} /> Rejeter
                      </button>
                    </div>
                  )}

                  <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" onClick={() => { setContactOpen(active); setContactBody(''); }}>
                    <MessageSquare size={14} /> Contacter le client
                  </button>

                  <h3>Historique chronologique</h3>
                  {(active.history ?? []).length === 0 ? <p className="cp-hint">Aucun mouvement enregistré.</p> : (
                    <ul className="ops-timeline">
                      {(active.history ?? []).slice(-10).reverse().map((row) => (
                        <li key={row.id}>
                          <strong>{statusLabel('request', row.toStatus)}</strong>
                          <small>{formatDateTime(row.createdAt)} · {row.actorName || 'Système'}</small>
                          {row.reason ? <p>{row.reason}</p> : null}
                        </li>
                      ))}
                    </ul>
                  )}

                </aside>
              </div>
            </div>
          </section>
        </div>
      ) : null}

      {decision ? (
        <div className="cp-modal-backdrop" role="presentation">
          <section className="cp-modal" role="dialog" aria-modal="true" aria-label="Décision sur le dossier">
            <header className="cp-modal__head">
              <div>
                <h2>{DECISION_LABELS[decision]}</h2>
                <small>
                  {decision === 'validate'
                    ? 'Le dossier validé sera transmis au responsable financier.'
                    : 'Le motif est communiqué et conservé dans le circuit.'}
                </small>
              </div>
              <button type="button" className="cp-modal__close" onClick={() => setDecision(null)} aria-label="Fermer">✕</button>
            </header>
            <div className="cp-modal__body">
              <label className="cp-field">
                <span>
                  {decision === 'reject'
                    ? 'Motif du rejet (obligatoire)'
                    : decision === 'return'
                      ? 'Corrections attendues (obligatoire)'
                      : decision === 'complement'
                        ? 'Informations complémentaires à obtenir (obligatoire)'
                        : 'Observation (facultative)'}
                </span>
                <textarea
                  className="cp-textarea"
                  rows={4}
                  value={decisionNote}
                  onChange={(e) => setDecisionNote(e.target.value)}
                  placeholder={
                    decision === 'validate'
                      ? 'Précisions pour le financier…'
                      : decision === 'complement'
                        ? 'Ex. : justificatif de domicile ou date de démarrage précise…'
                        : 'Expliquez précisément ce qui doit être corrigé…'
                  }
                />
              </label>
            </div>
            <footer className="cp-modal__foot">
              <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => setDecision(null)}>Annuler</button>
              <button
                type="button"
                className={`cp-btn ${decision === 'reject' ? 'cp-btn--danger' : 'cp-btn--primary'} cp-btn--sm`}
                disabled={busy}
                onClick={() => void submitDecision()}
              >
                <Send size={14} /> {busy ? 'Enregistrement…' : DECISION_LABELS[decision]}
              </button>
            </footer>
          </section>
        </div>
      ) : null}

      {contactOpen ? (
        <div className="cp-modal-backdrop" role="presentation">
          <section className="cp-modal" role="dialog" aria-modal="true" aria-label="Contacter le client">
            <header className="cp-modal__head">
              <div><h2>Contacter le client</h2><small>{contactOpen.reference} · {clientOf(contactOpen)}</small></div>
              <button type="button" className="cp-modal__close" onClick={() => setContactOpen(null)} aria-label="Fermer">✕</button>
            </header>
            <div className="cp-modal__body">
              <label className="cp-field">
                <span>Message transmis dans la messagerie du dossier</span>
                <textarea className="cp-textarea" rows={5} value={contactBody} onChange={(e) => setContactBody(e.target.value)} placeholder="Votre message au client…" />
              </label>
            </div>
            <footer className="cp-modal__foot">
              <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => setContactOpen(null)}>Annuler</button>
              <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" disabled={busy || contactBody.trim().length < 5} onClick={() => void contactClient()}>
                <Send size={14} /> {busy ? 'Envoi…' : 'Envoyer au client'}
              </button>
            </footer>
          </section>
        </div>
      ) : null}
    </>
  );
}
