// Détail d'une demande : fiche, pièces jointes, missions liées et historique.
// Aucune action d'annulation n'est proposée : une demande envoyée suit son
// circuit de traitement (consigne du 09/11).
import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, MessageSquare } from 'lucide-react';
import { Alert, Badge, Button, Empty, Input, Modal, PageHeader, Select, Spinner, Textarea } from '../../components/ui';
import { ApiError } from '../../api/client';
import { requestsApi, type RequestDetail } from '../../api/endpoints';
import { useAuth } from '../../auth/AuthContext';
import { formatDate, formatFcfa, statusLabel } from '../../common/format';
import { AssistantPanel } from '../assistant/AssistantPanel';
import { WorkflowPanel } from './WorkflowPanel';
import './requests.css';

export function RequestDetailPage() {
  const { publicId = '' } = useParams<{ publicId: string }>();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  // Le détail est partagé : depuis l'espace agent, on revient à sa propre liste.
  const inAgentSpace = pathname.startsWith('/espace-agent');
  const [request, setRequest] = useState<RequestDetail | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [assignOpen, setAssignOpen] = useState(false);
  const [agentPublicId, setAgentPublicId] = useState('');
  const [assignNote, setAssignNote] = useState('');
  const [statusOpen, setStatusOpen] = useState(false);
  const [nextStatus, setNextStatus] = useState('');
  const [statusReason, setStatusReason] = useState('');
  const [actionError, setActionError] = useState('');
  const [attaching, setAttaching] = useState(false);
  const [attachError, setAttachError] = useState('');
  const [completeOpen, setCompleteOpen] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [completeError, setCompleteError] = useState('');
  const [completeForm, setCompleteForm] = useState({
    title: '',
    description: '',
    location: '',
    budgetFcfa: '',
    contactPhone: '',
    desiredStartDate: '',
    desiredEndDate: '',
    constraintsText: '',
  });
  const { can } = useAuth();

  const load = useCallback(async () => {
    try {
      setRequest(await requestsApi.get(publicId));
      setError('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Demande introuvable.');
    } finally {
      setLoading(false);
    }
  }, [publicId]);

  useEffect(() => { void load(); }, [load]);

  const assign = async () => {
    setActionError('');
    try {
      await requestsApi.assign(publicId, agentPublicId.trim(), assignNote.trim() || undefined);
      setAssignOpen(false);
      setAgentPublicId('');
      setAssignNote('');
      void load();
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Affectation refusée.');
    }
  };

  const changeStatus = async () => {
    setActionError('');
    try {
      await requestsApi.setStatus(publicId, nextStatus, statusReason.trim() || undefined);
      setStatusOpen(false);
      setNextStatus('');
      setStatusReason('');
      void load();
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Transition refusée.');
    }
  };

  const openComplete = () => {
    setCompleteError('');
    setCompleteForm({
      title: request?.title ?? '',
      description: request?.description ?? '',
      location: request?.location ?? '',
      budgetFcfa: request?.budgetFcfa ? String(request.budgetFcfa) : '',
      contactPhone: request?.contactPhone ?? '',
      desiredStartDate: request?.desiredStartDate ? String(request.desiredStartDate).slice(0, 10) : '',
      desiredEndDate: request?.desiredEndDate ? String(request.desiredEndDate).slice(0, 10) : '',
      constraintsText: request?.constraintsText ?? '',
    });
    setCompleteOpen(true);
  };

  const submitComplete = async () => {
    setCompleteError('');
    setCompleting(true);
    try {
      const body: Record<string, unknown> = {};
      if (completeForm.title.trim()) body.title = completeForm.title.trim();
      if (completeForm.description.trim()) body.description = completeForm.description.trim();
      if (completeForm.location.trim()) body.location = completeForm.location.trim();
      if (completeForm.budgetFcfa.trim()) body.budgetFcfa = Number(completeForm.budgetFcfa);
      body.contactPhone = completeForm.contactPhone.trim() || null;
      body.desiredStartDate = completeForm.desiredStartDate.trim() || null;
      body.desiredEndDate = completeForm.desiredEndDate.trim() || null;
      body.constraintsText = completeForm.constraintsText.trim() || null;
      await requestsApi.update(publicId, body);
      setCompleteOpen(false);
      void load();
    } catch (err) {
      setCompleteError(err instanceof ApiError ? err.message : 'Complétion du dossier refusée.');
    } finally {
      setCompleting(false);
    }
  };

  const addAttachments = async (selected: FileList | null) => {
    if (!selected || selected.length === 0) return;
    setAttaching(true);
    setAttachError('');
    try {
      for (const file of Array.from(selected)) {
        await requestsApi.uploadAttachment(publicId, file);
      }
      await load();
    } catch (err) {
      setAttachError(err instanceof ApiError ? err.message : 'Envoi de la pièce jointe impossible.');
    } finally {
      setAttaching(false);
    }
  };

  const canAssign = can('request.assign');
  const canUpdateStatus = can('request.update');
  const isInternal =
    canAssign || canUpdateStatus || can('request.view_all') || can('payment.view_all') || can('mission.create_order');
  const missions = request?.missions ?? [];
  const history = request?.history ?? [];

  if (loading) return <Spinner label="Chargement de la demande…" />;
  if (error || !request) return <Alert kind="error">{error || 'Demande introuvable.'}</Alert>;

  return (
    <>
      <PageHeader
        title={`Demande ${request.reference}`}
        subtitle={request.title}
      >
        <Badge status={request.status} label={statusLabel('request', request.status)} />
        <button type="button" className="btn btn--secondary" onClick={() => navigate('/demandes')}><ArrowLeft size={15} /> Retour</button>
        {inAgentSpace ? (
          <>
            <Link className="btn btn--secondary" to="/espace-agent/messages">
              <MessageSquare size={15} /> Messagerie
            </Link>
            <Link className="btn btn--primary" to="/espace-agent/demandes">
              <ArrowLeft size={15} /> Retour
            </Link>
          </>
        ) : null}
      </PageHeader>

      <div className="request-summary" style={{ marginBottom: 16 }}>
        <div className="request-summary__item">
          <span>Statut</span>
          <strong>{statusLabel('request', request.status)}</strong>
        </div>
        <div className="request-summary__item">
          <span>Secteur / service</span>
          <strong>{request.categoryName ?? 'Non précisé'}</strong>
        </div>
        <div className="request-summary__item">
          <span>Lieu</span>
          <strong>{request.location}</strong>
        </div>
        <div className="request-summary__item">
          <span>Budget indicatif</span>
          <strong className="money">{request.budgetFcfa ? formatFcfa(request.budgetFcfa) : '—'}</strong>
        </div>
        <div className="request-summary__item">
          <span>Envoyée le</span>
          <strong>{formatDate(request.createdAt)}</strong>
        </div>
      </div>

      {isInternal ? <AssistantPanel requestPublicId={request.publicId} /> : null}

      <div className="request-detail-grid">
        <div style={{ display: 'grid', gap: 16 }}>
          <section className="card">
            <h2 className="request-section-title">Le besoin</h2>
            <p style={{ marginTop: 0, whiteSpace: 'pre-wrap' }}>{request.description}</p>
            <div className="detail-grid" style={{ marginTop: 8 }}>
              <p>
                <span>Dates souhaitées</span>
                <strong>
                  {request.desiredStartDate ? formatDate(request.desiredStartDate) : '—'} →{' '}
                  {request.desiredEndDate ? formatDate(request.desiredEndDate) : '—'}
                </strong>
              </p>
              <p><span>Référence</span><strong className="mono">{request.reference}</strong></p>
            </div>
            {request.constraintsText ? (
              <>
                <h3>Contraintes particulières</h3>
                <p>{request.constraintsText}</p>
              </>
            ) : null}
            <div style={{ display: 'flex', gap: 10, marginTop: 14, flexWrap: 'wrap' }}>
              <Link to="/messages" className="btn btn--secondary" style={{ textDecoration: 'none' }}>
                Échanger sur ce dossier
              </Link>
            </div>
          </section>

          <section className="card">
            <h2 className="request-section-title">
              Mission liée
              <Badge status="neutral" label={`${missions.length}`} />
            </h2>
            {missions.length === 0 ? (
              <Empty>Aucune mission n’est encore créée pour cette demande.</Empty>
            ) : (
              <div className="request-missions">
                {missions.map((mission) => (
                  <div key={mission.publicId} className="request-mission">
                    <div className="request-mission__meta">
                      <Link to={`/missions/${mission.publicId}`} style={{ fontWeight: 700 }}>
                        Mission {mission.publicId}
                      </Link>
                      <small>Montant : {formatFcfa(mission.amount)}</small>
                    </div>
                    <Badge status={mission.status} label={statusLabel('mission', mission.status)} />
                    <Link to={`/missions/${mission.publicId}`} className="btn btn--secondary btn--sm">
                      Ouvrir
                    </Link>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="card">
            <h2 className="request-section-title">Pièces jointes et images</h2>
            {attachError ? <Alert kind="error">{attachError}</Alert> : null}
            {(request.attachments ?? []).length === 0 ? (
              <Empty>Aucune pièce jointe pour cette demande.</Empty>
            ) : (
              <ul className="plain-list">
                {(request.attachments ?? []).map((attachment) => (
                  <li key={attachment.publicId}>
                    <strong>{attachment.originalName}</strong>
                    <small>{Math.max(1, Math.round(attachment.sizeBytes / 1024))} Ko</small>
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => void requestsApi.downloadAttachment(publicId, attachment.publicId, attachment.originalName)}
                    >
                      Télécharger
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            <label className="field" style={{ marginTop: 12 }}>
              <span>Ajouter une pièce jointe ou une image</span>
              <input
                type="file"
                multiple
                disabled={attaching}
                accept="image/png,image/jpeg,image/webp,application/pdf"
                onChange={(e) => void addAttachments(e.target.files)}
              />
            </label>
            <p className="card-note">
              {attaching ? 'Envoi en cours…' : 'PNG, JPEG, WebP ou PDF — 8 Mo maximum par fichier.'}
            </p>
          </section>
        </div>

        <div style={{ display: 'grid', gap: 16 }}>
          {isInternal ? <WorkflowPanel requestPublicId={request.publicId} onUpdated={() => void load()} /> : null}

          <section className="card">
            <h2 className="request-section-title">Historique des statuts</h2>
            {history.length === 0 ? (
              <Empty>Historique non encore disponible.</Empty>
            ) : (
              <ol className="request-history">
                {history.map((entry, index) => (
                  <li key={entry.id ?? index} className={index === history.length - 1 ? 'is-current' : ''}>
                    <StrongStatus status={entry.toStatus} />
                    <small>{formatDate(entry.createdAt)}</small>
                    {entry.reason ? <p>{entry.reason}</p> : null}
                  </li>
                ))}
              </ol>
            )}
          </section>

          {canAssign || canUpdateStatus ? (
            <section className="card">
              <h2 className="request-section-title">Traitement du dossier</h2>
              <div style={{ display: 'grid', gap: 10 }}>
                {canAssign ? (
                  <Button onClick={() => setAssignOpen(true)}>Affecter / transmettre…</Button>
                ) : null}
                {canUpdateStatus ? (
                  <Button variant="secondary" onClick={() => setStatusOpen(true)}>Changer le statut…</Button>
                ) : null}
                {canAssign || canUpdateStatus ? (
                  <Button variant="secondary" onClick={openComplete}>Compléter le dossier…</Button>
                ) : null}
              </div>
              <p className="card-note" style={{ marginBottom: 0 }}>
                Toute transition est contrôlée côté serveur et conservée dans l’historique.
              </p>
            </section>
          ) : null}
        </div>
      </div>

      <Modal open={assignOpen} title="Affecter / transmettre la demande" onClose={() => setAssignOpen(false)}>
        {actionError ? <Alert kind="error">{actionError}</Alert> : null}
        <p style={{ marginTop: 0 }}>
          Identifiant public de l’agent interne destinataire (il doit disposer des droits de traitement).
        </p>
        <Input label="Agent destinataire (public_id)" value={agentPublicId} onChange={setAgentPublicId} required />
        <Textarea label="Note de transmission (optionnelle)" value={assignNote} onChange={setAssignNote} rows={3} />
        <Button onClick={() => void assign()} disabled={agentPublicId.trim().length < 3}>
          Confirmer l’affectation
        </Button>
      </Modal>

      <Modal open={completeOpen} title="Compléter le dossier" onClose={() => setCompleteOpen(false)}>
        {completeError ? <Alert kind="error">{completeError}</Alert> : null}
        <p style={{ marginTop: 0 }}>
          Complétez les informations manquantes du dossier (agent habilité). Les champs sensibles (client, statut, affectation) ne sont pas modifiables ici.
        </p>
        <Input label="Titre" value={completeForm.title} onChange={(v) => setCompleteForm((f) => ({ ...f, title: v }))} />
        <Textarea label="Description" value={completeForm.description} onChange={(v) => setCompleteForm((f) => ({ ...f, description: v }))} rows={4} />
        <Input label="Lieu" value={completeForm.location} onChange={(v) => setCompleteForm((f) => ({ ...f, location: v }))} />
        <Input label="Budget indicatif (FCFA)" value={completeForm.budgetFcfa} onChange={(v) => setCompleteForm((f) => ({ ...f, budgetFcfa: v }))} />
        <Input label="Téléphone de contact" value={completeForm.contactPhone} onChange={(v) => setCompleteForm((f) => ({ ...f, contactPhone: v }))} />
        <Input label="Date de début souhaitée" type="date" value={completeForm.desiredStartDate} onChange={(v) => setCompleteForm((f) => ({ ...f, desiredStartDate: v }))} />
        <Input label="Date de fin souhaitée" type="date" value={completeForm.desiredEndDate} onChange={(v) => setCompleteForm((f) => ({ ...f, desiredEndDate: v }))} />
        <Textarea label="Contraintes particulières" value={completeForm.constraintsText} onChange={(v) => setCompleteForm((f) => ({ ...f, constraintsText: v }))} rows={3} />
        <Button onClick={() => void submitComplete()} disabled={completing}>
          {completing ? 'Enregistrement…' : 'Enregistrer les modifications'}
        </Button>
      </Modal>

      <Modal open={statusOpen} title="Changer le statut de la demande" onClose={() => setStatusOpen(false)}>
        {actionError ? <Alert kind="error">{actionError}</Alert> : null}
        <p style={{ marginTop: 0 }}>
          Les transitions autorisées sont contrôlées côté serveur. L’annulation n’est plus proposée depuis cet écran.
        </p>
        <Select
          label="Nouveau statut"
          value={nextStatus as 'in_review' | 'assigned' | 'mission_created' | 'closed' | ''}
          onChange={(v) => setNextStatus(v)}
          options={[
            { value: 'in_review', label: 'En examen' },
            { value: 'assigned', label: 'Affectée' },
            { value: 'mission_created', label: 'Mission créée' },
            { value: 'closed', label: 'Clôture' },
          ]}
        />
        <Input label="Motif (souvent requis pour la clôture)" value={statusReason} onChange={setStatusReason} />
        <Button onClick={() => void changeStatus()} disabled={!nextStatus}>
          Appliquer la transition
        </Button>
      </Modal>
    </>
  );
}

function StrongStatus({ status }: { status: string }) {
  return (
    <strong style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
      <Badge status={status} label={statusLabel('request', status)} />
    </strong>
  );
}
