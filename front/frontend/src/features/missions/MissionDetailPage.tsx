// Détail de mission — suivi du workflow (§8) et actions dépendant du rôle (R7 : transitions validées côté serveur).
import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { ApiError } from '../../api/client';
import { missionsApi, type MissionDetail } from '../../api/endpoints';
import { useAuth } from '../../auth/AuthContext';
import { ProviderMissionDetailPage } from '../prestataire/ProviderMissionDetailPage';
import { Alert, Badge, Button, Empty, Input, Modal, PageHeader, Spinner, Textarea } from '../../components/ui';
import { formatDateTime, formatFcfa, statusLabel } from '../../common/format';

export function MissionDetailPage() {
  const { publicId = '' } = useParams<{ publicId: string }>();
  const navigate = useNavigate();
  const { can, roles } = useAuth();
  // Client particulier : la confirmation de fin de mission n'est pas proposée
  // dans son espace (consigne du 09/11). Le suivi reste consultable.
  const isIndividualClient = roles.includes('client') && !roles.includes('client_company');
  const [mission, setMission] = useState<MissionDetail | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [actionError, setActionError] = useState('');
  const [actionInfo, setActionInfo] = useState('');
  const [declineOpen, setDeclineOpen] = useState(false);
  const [declineReason, setDeclineReason] = useState('');
  const [evidenceOpen, setEvidenceOpen] = useState(false);
  const [evidenceNote, setEvidenceNote] = useState('');
  const [issueOpen, setIssueOpen] = useState(false);
  const [issueNote, setIssueNote] = useState('');

  const load = useCallback(async () => {
    try {
      setMission(await missionsApi.get(publicId));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Mission introuvable.');
    } finally {
      setLoading(false);
    }
  }, [publicId]);

  useEffect(() => { void load(); }, [load]);

  const act = async (fn: () => Promise<unknown>, info: string) => {
    setActionError('');
    setActionInfo('');
    try {
      await fn();
      setActionInfo(info);
      void load();
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Action refusée par le serveur.');
    }
  };

  if (roles.includes('provider')) return <ProviderMissionDetailPage />;
  if (loading) return <Spinner label="Chargement de la mission…" />;
  if (error || !mission) return <Alert kind="error">{error || 'Mission introuvable.'}</Alert>;

  const st = mission.status;
  const schedules = mission.schedules ?? [];
  const orders = mission.orders ?? [];
  const evidences = mission.evidences ?? [];
  const payments = mission.payments ?? [];
  const receipts = mission.receipts ?? [];
  const history = mission.history ?? [];
  const deposit = schedules.find((s) => s.kind === 'deposit');
  const balance = schedules.find((s) => s.kind === 'balance');

  return (
    <>
      <PageHeader title={`Mission ${mission.publicId}`} subtitle={`Échéancier à ${deposit && balance ? 'deux échéances' : 'une échéance'} — commission figée à ${mission.commissionRatePct} % (R3)`}>
        <Badge status={st} label={statusLabel('mission', st)} />
        <button type="button" className="btn btn--secondary" onClick={() => navigate('/missions')}><ArrowLeft size={15} /> Retour</button>
        <Button variant="secondary" onClick={() => void missionsApi.downloadOrderPdf(mission.publicId)}>
          Ordre de mission PDF
        </Button>
      </PageHeader>

      {actionError ? <Alert kind="error">{actionError}</Alert> : null}
      {actionInfo ? <Alert kind="success">{actionInfo}</Alert> : null}

      {st === 'draft_order' && can('mission.send_order') ? (
        <section className="card">
          <h2>Ordre de mission préparé</h2>
          <p className="card-note">
            Vérifiez le prestataire, le montant et la commission avant l’envoi. Le prestataire reçoit une
            notification et l’ordre de mission PDF devient téléchargeable.
          </p>
          <Button onClick={() => void act(() => missionsApi.sendOrder(publicId, 'ORDRE_ENVOYE'), 'Ordre de mission envoyé au prestataire.')}>
            Envoyer l’ordre de mission
          </Button>
        </section>
      ) : null}

      {st === 'order_sent' && can('mission.accept') ? (
        <section className="card">
          <h2>Ordre de mission envoyé — votre décision</h2>
          <div style={{ display: 'flex', gap: 10 }}>
            <Button onClick={() => void act(() => missionsApi.respond(publicId, 'accept', 'Ordre accepté — acompte attendu.'), 'Ordre accepté — acompte attendu.')}>
              Accepter la mission
            </Button>
            <Button variant="danger" onClick={() => setDeclineOpen(true)}>Refuser (motif obligatoire)</Button>
          </div>
        </section>
      ) : null}

      <section className="card">
        <h2>Fiche de mission</h2>
        <div className="detail-grid">
          <p><span>Montant</span><strong className="money">{formatFcfa(mission.amount)}</strong></p>
          <p><span>Acompte requis</span><strong className="money">{formatFcfa(mission.depositAmount)}</strong></p>
          <p><span>Commission ALL BUSINESS ({mission.commissionRatePct} %)</span><strong className="money">{formatFcfa(mission.commission?.estimatedCommission ?? Math.round(mission.amount * mission.commissionRatePct / 100))}</strong></p>
          <p><span>Net prestataire</span><strong className="money">{formatFcfa(mission.commission?.estimatedProviderNet ?? mission.amount - Math.round(mission.amount * mission.commissionRatePct / 100))}</strong></p>
          <p><span>Créée le</span><strong>{formatDateTime(mission.createdAt)}</strong></p>
          {(mission.startDate ?? mission.endDate) ? (
            <p><span>Dates prévues</span><strong>{mission.startDate ?? '—'} → {mission.endDate ?? '—'}</strong></p>
          ) : null}
        </div>
        {mission.description ? (
          <>
            <h3>Travail à effectuer</h3>
            <p>{mission.description}</p>
          </>
        ) : null}
        <div className="card" style={{ margin: '14px 0 0', background: 'var(--surface2)' }}>
          <h3 style={{ marginTop: 0 }}>Répartition financière</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12 }}>
            <div><span className="card-note">Payé par le client</span><strong className="money" style={{ display: 'block', fontSize: 18 }}>{formatFcfa(mission.amount)}</strong></div>
            <div><span className="card-note">Commission ALL BUSINESS ({mission.commissionRatePct} %)</span><strong className="money" style={{ display: 'block', fontSize: 18, color: '#d97706' }}>{formatFcfa(mission.commission?.estimatedCommission ?? Math.round(mission.amount * mission.commissionRatePct / 100))}</strong></div>
            <div><span className="card-note">Reversé au prestataire</span><strong className="money" style={{ display: 'block', fontSize: 18, color: '#10b981' }}>{formatFcfa(mission.commission?.estimatedProviderNet ?? mission.amount - Math.round(mission.amount * mission.commissionRatePct / 100))}</strong></div>
          </div>
        </div>
      </section>

      <section className="card">
        <h2>Échéancier (R2)</h2>
        {schedules.length === 0 ? <Empty>Aucune échéance.</Empty> : (
          <ul className="kv-list">
            {schedules.map((s) => (
              <li key={s.id}>
                <span>{s.kind === 'deposit' ? 'Acompte' : s.kind === 'balance' ? 'Solde' : s.label ?? s.kind}</span>
                <strong className="money">{formatFcfa(s.amount)}</strong>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card">
        <h2>Actions du prestataire</h2>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          {['accepted', 'deposit_pending'].includes(st) && can('mission.start') ? (
            <Button onClick={() => void act(() => missionsApi.start(publicId), "Démarrage signalé. La prestation est lancée.")}>
              Signaler le démarrage
            </Button>
          ) : null}
          {st === 'in_progress' && can('mission.evidence') ? (
            <Button onClick={() => setEvidenceOpen(true)}>+ Ajouter une preuve</Button>
          ) : null}
          {st === 'in_progress' && can('mission.end') ? (
            <Button variant="danger" onClick={() => void act(() => missionsApi.end(publicId), 'Prestation terminée — attente de la confirmation client (délai de 72 h).')}>
              Signaler la fin
            </Button>
          ) : null}
          {['deposit_pending'].includes(st) ? <p className="card-note">Démarrage bloqué jusqu'à la confirmation de l'acompte (R2).</p> : null}
        </div>
      </section>

      {!isIndividualClient && ['evidence_submitted', 'awaiting_client_confirmation'].includes(st) && can('mission.confirm') ? (
        <section className="card">
          <h2>Confirmation client</h2>
          <div style={{ display: 'flex', gap: 10 }}>
            <Button onClick={() => void act(() => missionsApi.confirm(publicId, 'confirmed'), 'Exécution confirmée par le client — clôture du volet opérationnel.')}>
              Confirmer l'exécution
            </Button>
            <Button variant="danger" onClick={() => setIssueOpen(true)}>Signaler un problème</Button>
          </div>
        </section>
      ) : null}

      <section className="card">
        <h2>Ordres de mission ({orders.length})</h2>
        <table className="mini-table">
          <thead><tr><th>Version</th><th>Statut</th><th>Envoyé le</th></tr></thead>
          <tbody>
            {orders.map((o, i) => (
              <tr key={i}><td>v{o.version}</td><td>{o.status}</td><td>{o.sentAt ? formatDateTime(o.sentAt) : '—'}</td></tr>
            ))}
          </tbody>
        </table>            {orders.length > 0 && orders[orders.length - 1].content ? (
          <div className="mission-order">
            <h3>Dernier ordre de mission — version {mission.orders[mission.orders.length - 1].version}</h3>
            <dl className="mission-order__grid">
              <dt>Prestation</dt>
              <dd>{orders[orders.length - 1].content?.service?.title ?? mission.title}</dd>
              <dt>Lieu</dt>
              <dd>{orders[orders.length - 1].content?.location ?? mission.location ?? '—'}</dd>
              <dt>Dates</dt>
              <dd>
                {orders[orders.length - 1].content?.dates?.start ?? '—'}
                {' → '}
                {orders[orders.length - 1].content?.dates?.end ?? '—'}
              </dd>
              <dt>Montant</dt>
              <dd>{formatFcfa(orders[orders.length - 1].content?.amount ?? mission.amount)}</dd>
              <dt>Acompte</dt>
              <dd>{formatFcfa(orders[orders.length - 1].content?.depositAmount ?? mission.depositAmount)}</dd>
              <dt>Commission ALL BUSINESS</dt>
              <dd>
                {orders[orders.length - 1].content?.commissionRatePct ?? mission.commissionRatePct} % —{' '}
                {formatFcfa(Math.floor((mission.amount * (orders[orders.length - 1].content?.commissionRatePct ?? mission.commissionRatePct)) / 100))}
              </dd>
              <dt>Net prestataire</dt>
              <dd>{formatFcfa(mission.commission?.estimatedProviderNet ?? mission.amount - Math.floor((mission.amount * mission.commissionRatePct) / 100))}</dd>
              <dt>Conditions de démarrage</dt>
              <dd>{orders[orders.length - 1].content?.startConditions ?? '—'}</dd>
              <dt>Obligations</dt>
              <dd>{orders[orders.length - 1].content?.obligations ?? '—'}</dd>
              <dt>Clôture</dt>
              <dd>{orders[orders.length - 1].content?.closureConditions ?? '—'}</dd>
              <dt>Incidents</dt>
              <dd>{orders[orders.length - 1].content?.incidentTerms ?? '—'}</dd>
            </dl>
          </div>
        ) : null}
      </section>

      <section className="card">
        <h2>Preuves d'exécution ({mission.evidences.length})</h2>
        {evidences.length === 0 ? <Empty>Aucune preuve encore déposée.</Empty> : (
          <ul className="plain-list">
            {evidences.map((ev, i) => (
              <li key={i}><strong>{ev.kind}</strong><p>{ev.note ?? '—'}</p><small>{formatDateTime(ev.createdAt)}</small></li>
            ))}
          </ul>
        )}
      </section>

      <section className="card">
        <h2>Paiements ({mission.payments.length})</h2>
        {payments.length === 0 ? <Empty>Aucun paiement.</Empty> : (
          <ul className="kv-list">
            {payments.map((p) => (
              <li key={p.publicId}>
                <span>
                  <Badge status={p.status} label={statusLabel('payment', p.status)} />
                  {' '}{p.externalReference}
                </span>
                <strong className="money">{formatFcfa(p.amount)}</strong>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card">
        <h2>Reçus ({mission.receipts.length})</h2>
        {receipts.length === 0 ? <Empty>Aucun reçu.</Empty> : (
          <ul className="plain-list">
            {receipts.map((r) => (
              <li key={r.reference}><strong>{r.reference}</strong> ({r.type})<Badge status={r.status} /></li>
            ))}
          </ul>
        )}
      </section>

      <section className="card">
        <h2>Historique des transitions</h2>
        <ol className="timeline">
          {history.map((h, i) => (
            <li key={i}>
              <Badge status={h.toStatus} label={statusLabel('mission', h.toStatus)} />
              <small>{formatDateTime(h.createdAt)}{h.reason ? ` — ${h.reason}` : ''}</small>
            </li>
          ))}
        </ol>
      </section>

      <Modal open={declineOpen} title="Refuser l'ordre de mission" onClose={() => setDeclineOpen(false)}>
        <Input label="Motif du refus (obligatoire, R7)" value={declineReason} onChange={setDeclineReason} required />
        <Button variant="danger" disabled={declineReason.trim().length < 5}
          onClick={() => void act(() => missionsApi.respond(publicId, 'decline', declineReason), 'Ordre refusé.')}>
          Confirmer le refus
        </Button>
      </Modal>

      <Modal open={evidenceOpen} title="Ajouter une preuve d'exécution" onClose={() => setEvidenceOpen(false)}>
        <Textarea label="Description (travaux, photos, étapes)" value={evidenceNote} onChange={setEvidenceNote} required />
        <Button disabled={!evidenceNote.trim()}
          onClick={() => void act(() => missionsApi.addEvidence(publicId, { kind: 'progress', note: evidenceNote }), 'Preuve enregistrée.')}>
          Enregistrer la preuve
        </Button>
      </Modal>

      <Modal open={issueOpen} title="Signaler un problème" onClose={() => setIssueOpen(false)}>
        <Textarea label="Nature du problème (motif requis)" value={issueNote} onChange={setIssueNote} required />
        <Button variant="danger" disabled={!issueNote.trim()}
          onClick={() => void act(() => missionsApi.confirm(publicId, 'issue', issueNote), 'Problème signalé — mise en attente pour résolution.')}>
          Signaler
        </Button>
      </Modal>
    </>
  );
}
