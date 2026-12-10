// Dossier client — traitement par l'agent du centre d'appels.
// Structure : client, demande, pièces, observations, statut et historique.
// L'agent transmet exclusivement au responsable des opérations ; aucune action
// ne permet de transmettre directement au responsable financier.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ClipboardList,
  Download,
  FileSignature,
  FileText,
  Paperclip,
  PenLine,
  ShieldCheck,
  X,
} from 'lucide-react';
import { ApiError } from '../../api/client';
import {
  kycApi,
  requestsApi,
  type KycCase,
  type KycCaseDetail,
  type RequestDetail,
  type RequestWorkflow,
} from '../../api/endpoints';
import { useAuth } from '../../auth/AuthContext';
import { formatDate, formatDateTime, formatFcfa, statusLabel } from '../../common/format';
import { useAutoDismiss } from '../../common/hooks/useAutoDismiss';
import { AgentSpinner, StatusPill } from './agent-ui';
import { SignatureDialog } from './SignatureDialog';

function clientName(r: RequestDetail): string {
  const person = `${r.clientFirstName ?? ''} ${r.clientLastName ?? ''}`.trim();
  return person || 'Client';
}

const KYC_STATUS_LABELS: Record<string, string> = {
  pending: 'En attente d’examen',
  in_review: 'En cours de vérification',
  approved: 'Vérifié et approuvé',
  rejected: 'Rejeté',
  expired: 'Expiré',
};

const KYC_DOC_LABELS: Record<string, string> = {
  identity_document: 'Pièce d’identité',
  identity_document_recto: 'Pièce d’identité (recto)',
  identity_document_verso: 'Pièce d’identité (verso)',
  proof_of_address: 'Justificatif de domicile',
  business_registry: 'Registre du commerce (RCCM)',
  tax_certificate: 'Attestation fiscale (NIU)',
};

function asKycList(res: { items: KycCase[] } | KycCase[] | null): KycCase[] {
  if (!res) return [];
  return Array.isArray(res) ? res : res.items ?? [];
}

type BackState = { backTo?: string; backLabel?: string };

export function DossierAgentPage() {
  const { publicId = '' } = useParams<{ publicId: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const state = (location.state as BackState | null) ?? {};

  const [request, setRequest] = useState<RequestDetail | null>(null);
  const [workflow, setWorkflow] = useState<RequestWorkflow | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  useAutoDismiss(notice, setNotice, 3000);
  const [busy, setBusy] = useState(false);
  const [completeOpen, setCompleteOpen] = useState(false);
  const [completeError, setCompleteError] = useState('');
  const [signOpen, setSignOpen] = useState(false);
  const [signError, setSignError] = useState('');
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectNote, setRejectNote] = useState('');
  const [kycCase, setKycCase] = useState<KycCaseDetail | null>(null);
  const [kycLooked, setKycLooked] = useState(false);
  const [form, setForm] = useState({
    title: '',
    description: '',
    location: '',
    budgetFcfa: '',
    contactPhone: '',
    desiredStartDate: '',
    desiredEndDate: '',
    constraintsText: '',
  });

  const load = useCallback(async () => {
    try {
      const [detail, flow] = await Promise.all([
        requestsApi.get(publicId),
        requestsApi.getWorkflow(publicId).catch(() => null),
      ]);
      setRequest(detail);
      setWorkflow(flow);
      setError('');
      // Vérification KYC du client : résultats et pièces examinées.
      setKycLooked(false);
      const clientId = detail.clientPublicId;
      if (clientId) {
        try {
          const queue = asKycList(await kycApi.queue({ page: 1, pageSize: 100 }));
          const match = queue.find(
            (row) => (row.userPublicId ?? row.user_public_id) === clientId,
          );
          const publicId = match ? match.publicId ?? match.public_id ?? '' : '';
          if (publicId) setKycCase(await kycApi.case(publicId));
        } catch {
          /* dossier KYC non consultable : signalé dans la section dédiée */
        }
      }
      setKycLooked(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Dossier introuvable.');
    } finally {
      setLoading(false);
    }
  }, [publicId]);

  useEffect(() => { void load(); }, [load]);

  const signatureStep = useMemo(
    () => (workflow?.steps ?? []).find((step) => step.stage === 'agent_review' && step.action !== 'reject'),
    [workflow],
  );

  const observations = useMemo(
    () => (workflow?.steps ?? []).filter((step) => step.note),
    [workflow],
  );

  const back = () => {
    if (state.backTo) navigate(state.backTo);
    else navigate('/espace-agent/dossiers-clients');
  };

  const openComplete = () => {
    if (!request) return;
    setCompleteError('');
    setForm({
      title: request.title ?? '',
      description: request.description ?? '',
      location: request.location ?? '',
      budgetFcfa: request.budgetFcfa ? String(request.budgetFcfa) : '',
      contactPhone: request.contactPhone ?? '',
      desiredStartDate: request.desiredStartDate ? String(request.desiredStartDate).slice(0, 10) : '',
      desiredEndDate: request.desiredEndDate ? String(request.desiredEndDate).slice(0, 10) : '',
      constraintsText: request.constraintsText ?? '',
    });
    setCompleteOpen(true);
  };

  const submitComplete = async () => {
    setCompleteError('');
    setBusy(true);
    try {
      const body: Record<string, unknown> = {};
      if (form.title.trim()) body.title = form.title.trim();
      if (form.description.trim()) body.description = form.description.trim();
      if (form.location.trim()) body.location = form.location.trim();
      if (form.budgetFcfa.trim()) body.budgetFcfa = Number(form.budgetFcfa);
      body.contactPhone = form.contactPhone.trim() || null;
      body.desiredStartDate = form.desiredStartDate.trim() || null;
      body.desiredEndDate = form.desiredEndDate.trim() || null;
      body.constraintsText = form.constraintsText.trim() || null;
      await requestsApi.update(publicId, body);
      setCompleteOpen(false);
      setNotice('Les informations du dossier ont été enregistrées.');
      await load();
    } catch (err) {
      setCompleteError(err instanceof ApiError ? err.message : 'Enregistrement refusé.');
    } finally {
      setBusy(false);
    }
  };

  const transmit = async (signature: { signatureName: string; signatureImage?: string }) => {
    if (!workflow?.nextStage) return;
    setBusy(true);
    setSignError('');
    try {
      const res = await requestsApi.submitWorkflow(publicId, {
        stage: workflow.nextStage,
        action: 'transmit',
        signatureName: signature.signatureName,
        ...(signature.signatureImage ? { signatureImage: signature.signatureImage } : {}),
      });
      setSignOpen(false);
      setNotice(
        `Dossier signé et transmis au responsable des opérations. Étape suivante : ${res.nextStage ?? 'circuit terminé'}.`,
      );
      await load();
    } catch (err) {
      setSignError(err instanceof ApiError ? err.message : 'Signature ou transmission impossible.');
    } finally {
      setBusy(false);
    }
  };

  const reject = async () => {
    if (!workflow?.nextStage) return;
    setBusy(true);
    setError('');
    try {
      await requestsApi.submitWorkflow(publicId, {
        stage: workflow.nextStage,
        action: 'reject',
        note: rejectNote.trim(),
      });
      setRejectOpen(false);
      setRejectNote('');
      setNotice('Dossier rejeté. Le client reçoit automatiquement le motif dans sa messagerie.');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Rejet impossible.');
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <AgentSpinner label="Chargement du dossier…" />;
  if (error || !request) return <div className="cp-alert cp-alert--error">{error || 'Dossier introuvable.'}</div>;

  const nextStage = workflow?.nextStage ?? null;
  const canTransmit = nextStage === 'agent_review' && !workflow?.rejected && !signatureStep;
  const agentName = `${user?.firstName ?? ''} ${user?.lastName ?? ''}`.trim();
  const attachments = request.attachments ?? [];
  const history = request.history ?? [];
  const blockedStatuses = ['closed', 'cancelled', 'rejected', 'approved', 'assigned', 'mission_created'];
  const analysisUnavailable = blockedStatuses.includes(request.status) ? null : null;

  return (
    <>
      <button type="button" className="agent-back-link" onClick={back}>
        <ArrowLeft size={16} /> {state.backLabel ?? 'Retour aux dossiers'}
      </button>

      <header className="agent-detail-head">
        <div>
          <div className="agent-detail-head__eyebrow">Dossier client</div>
          <h1>{request.title}</h1>
          <p>{request.reference} · {clientName(request)}</p>
        </div>
        <StatusPill status={request.status} label={statusLabel('request', request.status)} />
      </header>

      {error ? <div className="cp-alert cp-alert--error">{error}</div> : null}
      {notice ? <div className="cp-alert cp-alert--success">{notice}</div> : null}

      <div className="agent-dossier-grid">
        <div className="agent-dossier-main">
          <section className="cp-card agent-detail-card">
            <div className="cp-card__head">
              <div><h2>Informations du client</h2><p>Identité et coordonnées disponibles pour ce dossier.</p></div>
            </div>
            <div className="cp-card__body">
              <table className="agent-fiche">
                <tbody>
                  <tr><th>Nom</th><td>{clientName(request)}</td></tr>
                  <tr><th>Type de client</th><td>{request.clientAccountType === 'client_company' ? 'Entreprise' : 'Particulier'}</td></tr>
                  <tr><th>Téléphone de contact</th><td>{request.contactPhone ?? '—'}</td></tr>
                  <tr><th>Identifiant client</th><td>{request.clientPublicId ?? '—'}</td></tr>
                </tbody>
              </table>
            </div>
          </section>

          <section className="cp-card agent-detail-card">
            <div className="cp-card__head">
              <div><h2>Demande du client</h2><p>Informations vérifiables et corrigeables par l’agent.</p></div>
              <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" onClick={openComplete}>
                <PenLine size={14} /> Compléter / corriger
              </button>
            </div>
            <div className="cp-card__body">
              <table className="agent-fiche agent-fiche--detail">
                <tbody>
                  <tr><th>Référence</th><td>{request.reference}</td><th>Statut</th><td>{statusLabel('request', request.status)}</td></tr>
                  <tr><th>Secteur</th><td>{request.categoryName ?? '—'}</td><th>Lieu</th><td>{request.location}</td></tr>
                  <tr><th>Budget indicatif</th><td>{request.budgetFcfa ? formatFcfa(request.budgetFcfa) : '—'}</td><th>Agent en charge</th><td>{request.agentName ?? agentName ?? '—'}</td></tr>
                  <tr><th>Dates souhaitées</th><td colSpan={3}>
                    {request.desiredStartDate ? formatDate(request.desiredStartDate) : '—'} → {request.desiredEndDate ? formatDate(request.desiredEndDate) : '—'}
                  </td></tr>
                  <tr><th>Description</th><td colSpan={3}><p className="agent-description">{request.description}</p></td></tr>
                  <tr><th>Contraintes</th><td colSpan={3}>{request.constraintsText ?? '—'}</td></tr>
                </tbody>
              </table>
            </div>
          </section>

          <section className="cp-card agent-detail-card">
            <div className="cp-card__head">
              <div><h2>Documents transmis</h2><p>{attachments.length} document(s) rattaché(s) au dossier.</p></div>
            </div>
            <div className="cp-card__body">
              {attachments.length === 0 ? (
                <div className="cp-empty"><Paperclip size={26} />Aucune pièce jointe.</div>
              ) : (
                <ul className="agent-file-list">
                  {attachments.map((attachment) => (
                    <li key={attachment.publicId}>
                      <span className="agent-file-list__icon"><FileText size={16} /></span>
                      <div>
                        <strong>{attachment.originalName}</strong>
                        <small>{Math.max(1, Math.round(attachment.sizeBytes / 1024))} Ko · déposée le {formatDate(attachment.createdAt)}</small>
                      </div>
                      <button
                        type="button"
                        className="cp-btn cp-btn--secondary cp-btn--sm"
                        onClick={() => void requestsApi.downloadAttachment(publicId, attachment.publicId, attachment.originalName)}
                      >
                        <Download size={13} /> Télécharger
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>

          <section className="cp-card agent-detail-card">
            <div className="cp-card__head">
              <div><h2>Vérification KYC</h2><p>Résultats, documents examinés et motifs de la vérification d’identité.</p></div>
              <ShieldCheck size={18} />
            </div>
            <div className="cp-card__body">
              {!kycLooked ? (
                <AgentSpinner label="Chargement de la vérification KYC…" />
              ) : !kycCase ? (
                <div className="cp-empty"><ShieldCheck size={26} />Aucun dossier KYC rattaché à ce client.</div>
              ) : (
                <>
                  <div className="agent-kyc-head">
                    <span className={`cp-badge cp-badge--${kycCase.status === 'approved' ? 'success' : kycCase.status === 'rejected' ? 'danger' : 'warning'}`}>
                      {KYC_STATUS_LABELS[kycCase.status] ?? kycCase.status}
                    </span>
                    <small className="cp-hint">Version {kycCase.currentVersion ?? kycCase.current_version ?? '—'} · {formatDate(kycCase.createdAt)}</small>
                  </div>
                  {kycCase.decisionReason ?? kycCase.decision_reason ? (
                    <p className="agent-kyc-reason">
                      <strong>Motif de la décision :</strong> {kycCase.decisionReason ?? kycCase.decision_reason}
                    </p>
                  ) : null}
                  <h3 className="agent-kyc-subtitle">Documents examinés</h3>
                  {(kycCase.documents ?? []).length === 0 ? <p className="cp-hint">Aucune pièce examinée.</p> : (
                    <ul className="agent-file-list">
                      {(kycCase.documents ?? []).map((doc) => (
                        <li key={doc.id}>
                          <span className="agent-file-list__icon"><FileText size={16} /></span>
                          <div>
                            <strong>{KYC_DOC_LABELS[doc.document_type] ?? doc.document_type}</strong>
                            <small>{doc.status === 'validated' ? 'Validé' : doc.status === 'rejected' ? 'Rejeté' : 'En attente'} · {formatDate(doc.submitted_at)}</small>
                          </div>
                          {doc.file_public_id ? (
                            <button
                              type="button"
                              className="cp-btn cp-btn--secondary cp-btn--sm"
                              onClick={() => void kycApi.downloadFile(String(doc.file_public_id), doc.original_name || 'document-kyc')}
                            >
                              <Download size={13} /> Consulter
                            </button>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  )}
                  {(kycCase.observations ?? []).length > 0 ? (
                    <>
                      <h3 className="agent-kyc-subtitle">Résultats et observations</h3>
                      <ul className="agent-observations">
                        {(kycCase.observations ?? []).map((observation) => (
                          <li key={observation.id}>
                            <strong>Observation de vérification</strong>
                            <p>{observation.note}</p>
                            <small>{formatDateTime(observation.created_at)}</small>
                          </li>
                        ))}
                      </ul>
                    </>
                  ) : null}
                </>
              )}
            </div>
          </section>

          <section className="cp-card agent-detail-card">
            <div className="cp-card__head">
              <div><h2>Motifs et observations</h2><p>Notes consignées lors des étapes du dossier.</p></div>
            </div>
            <div className="cp-card__body">
              {observations.length === 0 ? (
                <div className="cp-empty">Aucune observation enregistrée.</div>
              ) : (
                <ul className="agent-observations">
                  {observations.map((step, index) => (
                    <li key={`${step.stage}-${index}`}>
                      <strong>{step.stageLabel}</strong>
                      <p>{step.note}</p>
                      <small>{step.actorName ?? step.actorPublicId} · {formatDateTime(step.createdAt)}</small>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>

        </div>

        <aside className="agent-dossier-side">
          <section className="cp-card agent-detail-card">
            <div className="cp-card__head">
              <div><h2>Traitement du dossier</h2><p>Circuit agent → opérations.</p></div>
            </div>
            <div className="cp-card__body">
              <div className="agent-channel">
                <span className="agent-channel__step is-done"><ShieldCheck size={15} /> Agent</span>
                <span className="agent-channel__arrow">→</span>
                <span className={`agent-channel__step${nextStage === 'ops_review' ? ' is-next' : ''}`}><ClipboardList size={15} /> Opérations</span>
              </div>
              <p className="agent-note-inline">
                L’agent transmet exclusivement au responsable des opérations. La transmission au
                responsable financier relève des opérations, après validation du dossier et
                acceptation de l’ordre de mission par le prestataire.
              </p>

              {workflow?.rejected ? (
                <div className="cp-alert cp-alert--error">Ce dossier a été rejeté : aucune transmission supplémentaire n’est possible.</div>
              ) : null}

              {signatureStep ? (
                <div className="agent-signature-proof">
                  <h3><FileSignature size={15} /> Signature de l’agent</h3>
                  <p className="agent-signature-proof__name">{signatureStep.signatureName ?? signatureStep.actorName ?? 'Agent'}</p>
                  {signatureStep.signatureImage ? (
                    <img src={signatureStep.signatureImage} alt="Signature électronique de l’agent" />
                  ) : (
                    <small>Signature nominative enregistrée le {formatDateTime(signatureStep.createdAt)}.</small>
                  )}
                  <small>{signatureStep.actorName ?? signatureStep.actorPublicId} · {formatDateTime(signatureStep.createdAt)}</small>
                </div>
              ) : null}

              {!workflow?.rejected && canTransmit ? (
                <div className="agent-dossier-actions">
                  <button type="button" className="cp-btn cp-btn--primary" onClick={() => { setSignError(''); setSignOpen(true); }}>
                    <FileSignature size={15} /> Signer et transmettre au responsable
                  </button>
                  <button type="button" className="cp-btn cp-btn--danger cp-btn--sm" onClick={() => { setRejectNote(''); setRejectOpen(true); }}>
                    <X size={14} /> Rejeter le dossier
                  </button>
                </div>
              ) : null}

              {!workflow?.rejected && nextStage && !canTransmit ? (
                <p className="cp-hint">
                  Étape en cours : {workflow?.nextStageLabel ?? 'circuit terminé'}. Seul le responsable de cette étape peut poursuivre le circuit.
                </p>
              ) : null}

              {analysisUnavailable ? (
                <button
                  type="button"
                  className="cp-btn cp-btn--ghost cp-btn--sm"
                  disabled
                  title="Non disponible sur un dossier déjà traité ou clôturé"
                  onClick={() => navigate('/espace-agent/assistance-ia', { state: { requestPublicId: publicId } })}
                >
                  <ShieldCheck size={14} /> Analyser avec l’assistance IA
                </button>
              ) : (
                <button
                  type="button"
                  className="cp-btn cp-btn--ghost cp-btn--sm"
                  onClick={() => navigate('/espace-agent/assistance-ia', { state: { requestPublicId: publicId } })}
                >
                  <ShieldCheck size={14} /> Analyser avec l’assistance IA
                </button>
              )}

              {workflow?.steps?.length ? (
                <ol className="agent-workflow-mini">
                  {workflow.steps.map((step, index) => (
                    <li key={`${step.stage}-${index}`}>
                      <strong>{step.stageLabel} · {step.action === 'transmit' ? 'Transmis' : step.action === 'validate' ? 'Validé' : 'Rejeté'}</strong>
                      <small>{step.actorName ?? step.actorPublicId} · {formatDateTime(step.createdAt)}</small>
                    </li>
                  ))}
                </ol>
              ) : null}
            </div>
          </section>

          <section className="cp-card agent-detail-card">
            <div className="cp-card__head">
              <div><h2>Historique des statuts</h2><p>Date, heure et auteur de chaque changement.</p></div>
            </div>
            <div className="cp-card__body">
              {history.length === 0 ? (
                <div className="cp-empty">Historique non encore disponible.</div>
              ) : (
                <ol className="agent-history">
                  {history.map((entry, index) => (
                    <li key={entry.id ?? index} className={index === history.length - 1 ? 'is-current' : ''}>
                      <StatusPill status={entry.toStatus} label={statusLabel('request', entry.toStatus)} />
                      <div>
                        <small>{formatDateTime(entry.createdAt)} · {entry.actorName ?? 'Système'}</small>
                        {entry.reason ? <p>{entry.reason}</p> : null}
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </section>
        </aside>
      </div>

      {signOpen ? (
        <SignatureDialog
          defaultName={agentName}
          busy={busy}
          error={signError}
          onCancel={() => setSignOpen(false)}
          onConfirm={(signature) => void transmit(signature)}
        />
      ) : null}

      {completeOpen ? (
        <div className="cp-modal-backdrop" role="presentation" onClick={() => setCompleteOpen(false)}>
          <div className="cp-modal cp-modal--lg" role="dialog" aria-modal="true" aria-label="Compléter le dossier" onClick={(e) => e.stopPropagation()}>
            <div className="cp-modal__head">
              <div><h2>Compléter / corriger le dossier</h2><small>Champs autorisés à l’agent — les données sensibles restent verrouillées.</small></div>
              <button type="button" className="cp-modal__close" onClick={() => setCompleteOpen(false)} aria-label="Fermer"><X size={16} /></button>
            </div>
            <div className="cp-modal__body">
              {completeError ? <div className="cp-alert cp-alert--error">{completeError}</div> : null}
              <label className="cp-field"><span>Titre</span><input className="cp-input" value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} /></label>
              <label className="cp-field"><span>Description</span><textarea className="cp-input" rows={4} value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} /></label>
              <div className="cp-form-grid">
                <label className="cp-field"><span>Lieu</span><input className="cp-input" value={form.location} onChange={(e) => setForm((f) => ({ ...f, location: e.target.value }))} /></label>
                <label className="cp-field"><span>Budget indicatif (FCFA)</span><input className="cp-input" type="number" min={1} value={form.budgetFcfa} onChange={(e) => setForm((f) => ({ ...f, budgetFcfa: e.target.value }))} /></label>
                <label className="cp-field"><span>Téléphone de contact</span><input className="cp-input" value={form.contactPhone} onChange={(e) => setForm((f) => ({ ...f, contactPhone: e.target.value }))} /></label>
                <label className="cp-field"><span>Date de début souhaitée</span><input className="cp-input" type="date" value={form.desiredStartDate} onChange={(e) => setForm((f) => ({ ...f, desiredStartDate: e.target.value }))} /></label>
                <label className="cp-field"><span>Date de fin souhaitée</span><input className="cp-input" type="date" value={form.desiredEndDate} onChange={(e) => setForm((f) => ({ ...f, desiredEndDate: e.target.value }))} /></label>
              </div>
              <label className="cp-field"><span>Contraintes particulières</span><textarea className="cp-input" rows={3} value={form.constraintsText} onChange={(e) => setForm((f) => ({ ...f, constraintsText: e.target.value }))} /></label>
              <p className="cp-hint"><AlertTriangle size={13} /> Chaque modification est conservée dans l’historique du dossier.</p>
            </div>
            <div className="cp-modal__foot">
              <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => setCompleteOpen(false)}>Annuler</button>
              <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" disabled={busy} onClick={() => void submitComplete()}>
                {busy ? 'Enregistrement…' : 'Enregistrer les modifications'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {rejectOpen ? (
        <div className="cp-modal-backdrop" role="presentation" onClick={() => setRejectOpen(false)}>
          <div className="cp-modal" role="dialog" aria-modal="true" aria-label="Rejeter le dossier" onClick={(e) => e.stopPropagation()}>
            <div className="cp-modal__head">
              <div><h2>Rejeter le dossier</h2><small>Le motif sera transmis au client.</small></div>
              <button type="button" className="cp-modal__close" onClick={() => setRejectOpen(false)} aria-label="Fermer"><X size={16} /></button>
            </div>
            <div className="cp-modal__body">
              <label className="cp-field"><span>Motif du rejet (obligatoire)</span><textarea className="cp-input" rows={4} value={rejectNote} onChange={(e) => setRejectNote(e.target.value)} /></label>
            </div>
            <div className="cp-modal__foot">
              <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => setRejectOpen(false)}>Annuler</button>
              <button type="button" className="cp-btn cp-btn--danger cp-btn--sm" disabled={busy || rejectNote.trim().length < 5} onClick={() => void reject()}>
                Confirmer le rejet
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
