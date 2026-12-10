// Détail d'une demande — évolution précise, pièces jointes et missions liées.
import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Download, FileText, Paperclip, UserRound } from 'lucide-react';
import {
  missionsApi,
  paymentsApi,
  requestsApi,
  type ClientPaymentRequest,
  type MissionDetail,
  type PaymentItem,
  type RequestDetail,
} from '../../api/endpoints';
import {
  CAlert,
  CEmpty,
  CPageHead,
  CPanel,
  CSpinner,
  StatusBadge,
  errorMessage,
  formatDate,
  formatDateTime,
  formatFcfa,
  labelFor,
} from './client-ui';

interface ProgressStep {
  key: string;
  label: string;
  done: boolean;
  date?: string | null;
  detail?: string | null;
}

export function ClientRequestDetailPage() {
  const { publicId = '' } = useParams();
  const navigate = useNavigate();
  const [request, setRequest] = useState<RequestDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [downloading, setDownloading] = useState('');
  const [mission, setMission] = useState<MissionDetail | null>(null);
  const [payments, setPayments] = useState<PaymentItem[]>([]);
  const [paymentRequests, setPaymentRequests] = useState<ClientPaymentRequest[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const detail = await requestsApi.get(publicId);
      setRequest(detail);
      const firstMission = detail.missions?.[0]?.publicId;
      if (firstMission) {
        const [missionRes, payRes, requestRes] = await Promise.all([
          missionsApi.get(firstMission).catch(() => null),
          paymentsApi.list({ missionPublicId: firstMission, page: 1, pageSize: 100 }).catch(() => null),
          paymentsApi.requests({ missionPublicId: firstMission }).catch(() => null),
        ]);
        setMission(missionRes);
        setPayments(payRes ? (Array.isArray(payRes) ? payRes : payRes.items ?? []) : []);
        setPaymentRequests(requestRes ? (Array.isArray(requestRes) ? requestRes : requestRes.items ?? []) : []);
      } else {
        setMission(null);
        setPayments([]);
        setPaymentRequests([]);
      }
      setError('');
    } catch (err) {
      setError(errorMessage(err, 'Cette demande est introuvable.'));
    } finally {
      setLoading(false);
    }
  }, [publicId]);

  useEffect(() => { void load(); }, [load]);

  // Évolution automatique : le suivi est relu régulièrement depuis les données
  // réellement enregistrées, sans actualisation manuelle du client.
  useEffect(() => {
    const timer = window.setInterval(() => { void load(); }, 20000);
    return () => window.clearInterval(timer);
  }, [load]);

  const download = async (filePublicId: string, name: string) => {
    setDownloading(filePublicId);
    setInfo('');
    try {
      await requestsApi.downloadAttachment(publicId, filePublicId, name);
    } catch (err) {
      setInfo(errorMessage(err, 'Téléchargement impossible.'));
    } finally {
      setDownloading('');
    }
  };

  if (loading) return <CSpinner label="Chargement du dossier…" />;
  if (error || !request) {
    return (
      <>
        <CPageHead title="Demande" actions={<button type="button" className="cp-btn cp-btn--secondary" onClick={() => navigate('/espace-client/demandes')}><ArrowLeft size={15} /> Retour</button>} />
        <CAlert kind="error">{error || 'Demande introuvable.'}</CAlert>
      </>
    );
  }

  // Étapes construites à partir des opérations réelles (circuit, mission,
  // paiements) : les étapes existantes sont conservées, les autres ajoutées.
  const workflowSteps = request.workflow?.steps ?? [];
  const agentTransmit = workflowSteps.find((step) => step.stage === 'agent_review' && step.action === 'transmit');
  const agentSignature = workflowSteps.find((step) => step.stage === 'agent_review' && Boolean(step.signatureName || step.signatureImage));
  const opsReturn = workflowSteps.filter((step) => step.stage === 'ops_review' && step.action === 'return').slice(-1)[0];
  const opsValidate = workflowSteps.find((step) => step.stage === 'ops_review' && step.action === 'validate');
  const financeValidate = workflowSteps.find((step) => step.stage === 'finance_review' && step.action === 'validate');
  const complementStep = workflowSteps.find((step) => (step.note ?? '').toLowerCase().startsWith('complément demandé'));
  const returnedAt = opsReturn ? new Date(opsReturn.createdAt).getTime() : 0;
  const retransmitted = Boolean(
    opsReturn && agentTransmit && new Date(agentTransmit.createdAt).getTime() > returnedAt,
  );
  const order = mission?.orders?.[0] ?? null;
  const confirmedPaid = payments
    .filter((payment) => ['confirmed', 'reconciled'].includes(payment.status))
    .reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
  const paymentConfirmed = confirmedPaid > 0 || paymentRequests.some((row) => row.status === 'confirmed');
  const depositCovered = Boolean(mission && (Number(mission.depositAmount ?? 0) <= 0 || confirmedPaid >= Number(mission.depositAmount ?? 0)));
  const financeApproved = order?.financeDecision === 'approved';
  const missionStarted = Boolean(mission && ['in_progress', 'on_hold', 'evidence_submitted', 'awaiting_client_confirmation', 'completed', 'closed'].includes(mission.status));
  const missionEnded = Boolean(mission && ['evidence_submitted', 'awaiting_client_confirmation', 'completed', 'closed'].includes(mission.status));

  const progress: ProgressStep[] = [
    { key: 'created-received', label: 'Demande créée et reçue', done: true, date: request.createdAt },
    { key: 'transmitted-agent', label: "Demande transmise à l'agent du centre d'appel", done: Boolean(agentTransmit), date: agentTransmit?.createdAt },
    { key: 'taken', label: 'Dossier pris en charge', done: Boolean(agentTransmit) || ['in_review', 'assigned', 'mission_created', 'closed'].includes(request.status), date: agentTransmit?.createdAt },
    { key: 'verification', label: 'Vérification du dossier en cours', done: Boolean(agentTransmit) || Boolean(agentSignature), date: agentTransmit?.createdAt },
    { key: 'complement', label: 'Complément ou correction demandé', done: Boolean(complementStep), date: complementStep?.createdAt, detail: complementStep?.note },
    { key: 'completed-retransmitted', label: 'Dossier complété et retransmis', done: retransmitted, date: agentTransmit?.createdAt },
    { key: 'validated', label: 'Dossier validé', done: Boolean(opsValidate) || Boolean(financeValidate) || financeApproved, date: opsValidate?.createdAt },
    { key: 'provider-search', label: "Recherche d'un prestataire", done: Boolean(opsValidate) || Boolean(mission), date: opsValidate?.createdAt },
    { key: 'provider-assigned', label: 'Prestataire affecté', done: Boolean(mission), date: mission?.createdAt },
    { key: 'order-sent', label: 'Ordre de mission transmis', done: Boolean(order?.sentAt) && Boolean(financeApproved), date: order?.sentAt },
    { key: 'mission-accepted', label: 'Mission acceptée par le prestataire', done: Boolean(order?.providerSignedAt) || Boolean(mission && ['in_progress', 'on_hold', 'evidence_submitted', 'awaiting_client_confirmation', 'completed', 'closed'].includes(mission.status)), date: order?.providerSignedAt },
    { key: 'payment-waiting', label: "Paiement en attente de vérification", done: paymentRequests.some((row) => ['requested', 'proof_submitted'].includes(row.status)), date: paymentRequests[0]?.createdAt },
    { key: 'payment-confirmed', label: 'Paiement confirmé par le responsable financier', done: paymentConfirmed },
    { key: 'mission-running', label: "Mission en cours d'exécution", done: missionStarted },
    { key: 'closed', label: 'Mission terminée et dossier clôturé', done: missionEnded || request.status === 'closed' || mission?.status === 'closed' },
  ];
  const doneCount = progress.filter((step) => step.done).length;
  const percent = Math.round((doneCount / progress.length) * 100);
  const currentStep = progress.find((step) => !step.done)?.key;

  return (
    <>
      <CPageHead
        eyebrow={`Dossier ${request.reference || request.publicId}`}
        title={request.title}
        subtitle={`Soumise le ${formatDateTime(request.createdAt)} · ${request.categoryName || 'Secteur non précisé'}`}
        actions={<button type="button" className="cp-btn cp-btn--secondary" onClick={() => navigate('/espace-client/demandes')}><ArrowLeft size={15} /> Mes demandes</button>}
      />

      {info ? <CAlert kind={info.includes('impossible') ? 'error' : 'info'}>{info}</CAlert> : null}

      <CPanel title="Évolution du dossier" subtitle="Chaque changement de statut est horodaté." className="cp-card" bodyClassName="cp-card__body" >
        <div className="cp-between" style={{ marginBottom: 14 }}>
          <StatusBadge status={request.status} label={labelFor('request', request.status)} />
          <span className="cp-hint">Agent responsable : <strong style={{ color: 'var(--cp-ink)' }}>{(request as { agentName?: string }).agentName || 'en attente d’affectation'}</strong></span>
        </div>
        <div className="cp-progress" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
          <span style={{ width: `${percent}%` }} />
        </div>
        <p className="cp-hint" style={{ margin: '6px 0 14px' }}>{doneCount} étape(s) sur {progress.length} terminée(s) · {percent} %</p>
        <ul className="cp-timeline">
          {progress.map((step) => {
            const current = step.key === currentStep;
            return (
              <li key={step.key} style={{ opacity: step.done || current ? 1 : 0.55 }}>
                <strong>
                  {step.label}
                  {current ? ' — en cours' : step.done ? ' — terminée' : ' — en attente'}
                </strong>
                {step.detail ? <p>{step.detail}</p> : null}
                <small>{step.date ? formatDateTime(step.date) : step.done ? 'Terminée' : 'En attente'}</small>
              </li>
            );
          })}
        </ul>
      </CPanel>

      <div className="cp-detail-grid" style={{ marginTop: 16 }}>
        <div className="cp-stack">
          <CPanel title="Informations de la demande">
            <div className="cp-kv"><span>Référence</span><strong>{request.reference || request.publicId}</strong></div>
            <div className="cp-kv"><span>Secteur / service</span><strong>{request.categoryName || '—'}</strong></div>
            <div className="cp-kv"><span>Lieu d'intervention</span><strong>{request.location}</strong></div>
            <div className="cp-kv"><span>Date de soumission</span><strong>{formatDateTime(request.createdAt)}</strong></div>
            <div className="cp-kv"><span>Début souhaité</span><strong>{request.desiredStartDate ? formatDate(request.desiredStartDate) : 'Non précisé'}</strong></div>
            <div className="cp-kv"><span>Fin souhaitée</span><strong>{request.desiredEndDate ? formatDate(request.desiredEndDate) : 'Non précisée'}</strong></div>
            <div className="cp-kv"><span>Budget indicatif</span><strong>{request.budgetFcfa ? formatFcfa(request.budgetFcfa) : 'À définir'}</strong></div>
            <p style={{ fontSize: 13.3, color: 'var(--cp-ink-soft)', marginTop: 14, whiteSpace: 'pre-wrap' }}>{request.description}</p>
            {request.constraintsText ? (
              <div style={{ marginTop: 14, padding: 12, borderRadius: 11, background: 'var(--cp-surface-2)', border: '1px solid var(--cp-line)' }}>
                <strong style={{ fontSize: 12 }}>Informations complémentaires</strong>
                <p className="cp-hint" style={{ whiteSpace: 'pre-wrap', marginTop: 4 }}>{request.constraintsText}</p>
              </div>
            ) : null}
          </CPanel>

          <CPanel title="Pièces jointes" subtitle="Documents et photos transmis avec la demande.">
            {!request.attachments || request.attachments.length === 0 ? (
              <CEmpty icon={Paperclip}>Aucune pièce jointe sur ce dossier.</CEmpty>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {request.attachments.map((a) => (
                  <div key={a.publicId} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 10, border: '1px solid var(--cp-line)' }}>
                    <Paperclip size={15} />
                    <span style={{ flex: 1, minWidth: 0, fontSize: 12.8 }}>{a.originalName}<small className="cp-hint" style={{ display: 'block' }}>{Math.round(a.sizeBytes / 1024)} Ko</small></span>
                    <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" disabled={downloading === a.publicId} onClick={() => void download(a.publicId, a.originalName)}>
                      <Download size={14} /> {downloading === a.publicId ? '…' : 'Télécharger'}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </CPanel>
        </div>

        <div className="cp-stack">
          <CPanel title="Historique" subtitle="Traçabilité du traitement.">
            <ul className="cp-timeline">
              {(request.history && request.history.length > 0
                ? request.history
                : [{ id: 0, fromStatus: null, toStatus: request.status, reason: null, createdAt: request.createdAt }]
              ).map((h) => (
                <li key={h.id}>
                  <strong>{labelFor('request', h.toStatus)}</strong>
                  <small>{formatDateTime(h.createdAt)}</small>
                  {h.reason ? <p>{h.reason}</p> : null}
                </li>
              ))}
            </ul>
          </CPanel>

          <CPanel title="Missions liées" subtitle="Ordres de mission générés pour ce dossier.">
            {!request.missions || request.missions.length === 0 ? (
              <CEmpty icon={FileText}>Aucune mission pour le moment.</CEmpty>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {request.missions.map((m) => (
                  <button
                    key={m.publicId}
                    type="button"
                    className="cp-quick__item"
                    onClick={() => navigate(`/espace-client/missions/${m.publicId}`)}
                  >
                    <span className="cp-quick__icon"><FileText size={15} /></span>
                    <span style={{ flex: 1 }}>
                      <strong>{m.publicId}</strong>
                      <small>{formatFcfa(m.amount)} · {labelFor('mission', m.status)}</small>
                    </span>
                  </button>
                ))}
              </div>
            )}
          </CPanel>

          <CPanel title="Assistance" subtitle="Un agent suit votre dossier.">
            <div className="cp-row" style={{ gap: 10 }}>
              <UserRound size={18} />
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 13, fontWeight: 650 }}>Agent du centre d'appels</div>
                <div className="cp-hint">Échangez par la messagerie pour toute précision.</div>
              </div>
            </div>
            <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" style={{ marginTop: 12 }} onClick={() => navigate('/espace-client/messages')}>
              Ouvrir la messagerie
            </button>
          </CPanel>
        </div>
      </div>
    </>
  );
}
