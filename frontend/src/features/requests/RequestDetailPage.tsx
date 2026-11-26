// Détail d'une demande : fiche, pièces jointes, missions liées et historique.
// Aucune action d'annulation n'est proposée : une demande envoyée suit son
// circuit de traitement (consigne du 09/11).
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Alert, Badge, Button, Empty, Input, Modal, PageHeader, Select, Spinner, Textarea } from '../../components/ui';
import { ApiError } from '../../api/client';
import { requestsApi, type RequestDetail } from '../../api/endpoints';
import { useAuth } from '../../auth/AuthContext';
import { formatDate, formatFcfa, statusLabel } from '../../common/format';
import './requests.css';

export function RequestDetailPage() {
  const { publicId = '' } = useParams<{ publicId: string }>();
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
        <Button variant="ghost" onClick={() => void load()}>Rafraîchir</Button>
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
