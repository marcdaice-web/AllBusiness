// Détail d'une demande : fiche, historique, missions liées.
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ApiError } from '../../api/client';
import { requestsApi, missionsApi, type RequestDetail } from '../../api/endpoints';
import { Alert, Badge, Button, PageHeader, Spinner, Empty, Modal, Input } from '../../components/ui';
import { formatDate, formatFcfa, statusLabel } from '../../common/format';

export function RequestDetailPage() {
  const { publicId = '' } = useParams<{ publicId: string }>();
  const [request, setRequest] = useState<RequestDetail | null>(null);
  const [missions, setMissions] = useState<{ publicId: string; status: string; amount: number }[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [actionError, setActionError] = useState('');

  const load = useCallback(async () => {
    try {
      const detail = await requestsApi.get(publicId);
      setRequest(detail);
      setMissions(
        Array.isArray(detail.missions)
          ? detail.missions.map((m) => ({
              publicId: String(m.publicId),
              status: String(m.status),
              amount: Number(m.amount ?? 0),
            }))
          : [],
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Demande introuvable.');
    } finally {
      setLoading(false);
    }
  }, [publicId]);

  useEffect(() => { void load(); }, [load]);

  const cancel = async () => {
    setActionError('');
    try {
      await requestsApi.cancel(publicId, cancelReason);
      setCancelOpen(false);
      setCancelReason('');
      void load();
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Annulation refusée.');
    }
  };

  if (loading) return <Spinner label="Chargement de la demande…" />;
  if (error || !request) return <Alert kind="error">{error || 'Demande introuvable.'}</Alert>;

  return (
    <>
      <PageHeader title={`Demande ${request.reference}`} subtitle={request.title}>
        <Badge status={request.status} label={statusLabel('request', request.status)} />
        <Button variant="ghost" onClick={() => void load()}>↻</Button>
      </PageHeader>

      <section className="card">
        <h2>Fiche</h2>
        <div className="detail-grid">
          <p><span>Lieu</span><strong>{request.location}</strong></p>
          <p><span>Créée le</span><strong>{formatDate(request.createdAt)}</strong></p>
          <p><span>Statut</span><Badge status={request.status} label={statusLabel('request', request.status)} /></p>
        </div>
        <h3>Description</h3>
        <p>{request.description}</p>
      </section>

      <section className="card">
        <h2>Missions liées</h2>
        {missions.length === 0 ? <Empty>Aucune mission encore créée pour cette demande.</Empty> : (
          <ul className="plain-list">
            {missions.map((m) => (
              <li key={m.publicId}>
                <Link to={`/missions/${m.publicId}`}><button type="button" className="btn btn--secondary">Mission {m.publicId}</button></Link>
                <Badge status={m.status} label={statusLabel('mission', m.status)} />
                <strong className="money">{formatFcfa(m.amount)}</strong>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card">
        <h2>Historique des statuts</h2>
        {(request.history ?? []).length === 0 ? <Empty>Histoire non encore disponible.</Empty> : (
          <ol className="timeline">
            {(request.history ?? []).map((h, i) => (
              <li key={i}>
                <Badge status={h.toStatus} label={statusLabel('request', h.toStatus)} />
                <small>{formatDate(h.createdAt)}{h.reason ? ` — ${h.reason}` : ''}</small>
              </li>
            ))}
          </ol>
        )}
      </section>

      <section className="card">
        <h2>Actions</h2>
        {['submitted', 'in_review'].includes(request.status) ? (
          <Button variant="danger" onClick={() => setCancelOpen(true)}>Annuler la demande</Button>
        ) : (
          <p className="card-note">Cette demande n'est plus annulable dans son état actuel.</p>
        )}
      </section>

      <Modal open={cancelOpen} title="Annuler la demande" onClose={() => setCancelOpen(false)}>
        {actionError ? <Alert kind="error">{actionError}</Alert> : null}
        <p>Un motif précis est obligatoire (R7) et sera conservé dans l'historique.</p>
        <Input label="Motif d'annulation" value={cancelReason} onChange={setCancelReason} required />
        <Button variant="danger" onClick={() => void cancel()} disabled={cancelReason.trim().length < 5}>
          Confirmer l'annulation
        </Button>
      </Modal>
    </>
  );
}
