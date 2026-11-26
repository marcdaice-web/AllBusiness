// Détail d'une mission — ordre de mission PDF, conditions financières, acompte,
// solde, paiements, reçus et confirmations réservées au client.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, CheckCircle2, Download, FileText, ReceiptText, Wallet } from 'lucide-react';
import { missionsApi, paymentsApi, receiptsApi, type PaymentItem, type ReceiptItem } from '../../api/endpoints';
import type { MissionDetail } from '../../api/endpoints';
import {
  CAlert,
  CEmpty,
  CModal,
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

const CONFIRMED = ['confirmed', 'reconciled'];
const AWAITING = ['awaiting_client_confirmation', 'evidence_submitted'];

export function ClientMissionDetailPage() {
  const { publicId = '' } = useParams();
  const navigate = useNavigate();
  const [mission, setMission] = useState<MissionDetail | null>(null);
  const [payments, setPayments] = useState<PaymentItem[]>([]);
  const [receipts, setReceipts] = useState<ReceiptItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [issueOpen, setIssueOpen] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [downloading, setDownloading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setMission(await missionsApi.get(publicId));
      const [payRes, recRes] = await Promise.all([
        paymentsApi.list({ missionPublicId: publicId, page: 1, pageSize: 100 }).catch(() => null),
        receiptsApi.list({ page: 1, pageSize: 100 }).catch(() => null),
      ]);
      const payList = payRes ? (Array.isArray(payRes) ? payRes : payRes.items ?? []) : [];
      setPayments(payList);
      const recList = recRes ? (Array.isArray(recRes) ? recRes : recRes.items ?? []) : [];
      setReceipts(recList.filter((r) => r.missionPublicId === publicId));
      setError('');
    } catch (err) {
      setError(errorMessage(err, 'Cette mission est introuvable.'));
    } finally {
      setLoading(false);
    }
  }, [publicId]);

  useEffect(() => { void load(); }, [load]);

  const paid = useMemo(
    () => payments.filter((p) => CONFIRMED.includes(p.status)).reduce((sum, p) => sum + Number(p.amount || 0), 0),
    [payments],
  );

  const order = mission?.orders?.[0];
  const providerName = `${mission?.providerFirstName ?? ''} ${mission?.providerLastName ?? ''}`.trim() || mission?.providerPublicId || '—';
  const balance = Math.max(0, Number(mission?.amount ?? 0) - paid);

  const downloadOrder = async () => {
    setDownloading(true);
    setInfo('');
    try {
      await missionsApi.downloadOrderPdf(publicId);
    } catch (err) {
      setInfo(errorMessage(err, "Le PDF de l'ordre de mission est indisponible."));
    } finally {
      setDownloading(false);
    }
  };

  const confirm = async (outcome: 'confirmed' | 'issue') => {
    setBusy(true);
    setError('');
    setInfo('');
    try {
      await missionsApi.confirm(publicId, outcome, note.trim() || undefined);
      setConfirmOpen(false);
      setIssueOpen(false);
      setNote('');
      setInfo(outcome === 'confirmed' ? 'Exécution confirmée. L’agent et le prestataire sont informés.' : 'Problème signalé. L’agent responsable prend le relais.');
      await load();
    } catch (err) {
      setError(errorMessage(err, 'Cette action est refusée à ce stade de la mission.'));
    } finally {
      setBusy(false);
    }
  };

  const downloadReceipt = async (reference: string) => {
    try {
      await receiptsApi.downloadPdf(reference);
    } catch (err) {
      setInfo(errorMessage(err, 'Le reçu est indisponible.'));
    }
  };

  if (loading) return <CSpinner label="Chargement de la mission…" />;
  if (error || !mission) {
    return (
      <>
        <CPageHead title="Mission" actions={<button type="button" className="cp-btn cp-btn--secondary" onClick={() => navigate('/espace-client/missions')}><ArrowLeft size={15} /> Retour</button>} />
        <CAlert kind="error">{error || 'Mission introuvable.'}</CAlert>
      </>
    );
  }

  const canConfirm = AWAITING.includes(mission.status);

  return (
    <>
      <CPageHead
        eyebrow={`Mission ${mission.publicId}`}
        title={mission.title || 'Ordre de mission'}
        subtitle={`${providerName} · ${mission.location || 'Lieu à confirmer'} · ${mission.startDate ? `début ${formatDate(mission.startDate)}` : 'dates à planifier'}`}
        actions={
          <>
            <button type="button" className="cp-btn cp-btn--secondary" onClick={() => navigate('/espace-client/missions')}><ArrowLeft size={15} /> Mes missions</button>
            <button type="button" className="cp-btn cp-btn--primary" disabled={downloading} onClick={() => void downloadOrder()}><Download size={15} /> {downloading ? 'Génération…' : 'Ordre de mission PDF'}</button>
          </>
        }
      />

      {info ? <CAlert kind={info.includes('indisponible') ? 'error' : 'success'}>{info}</CAlert> : null}
      {error ? <CAlert kind="error">{error}</CAlert> : null}

      <div className="cp-detail-grid">
        <div className="cp-stack">
          <CPanel title="Informations de la mission" action={<StatusBadge status={mission.status} label={labelFor('mission', mission.status)} />}>
            <div className="cp-kv"><span>Référence mission</span><strong>{mission.publicId}</strong></div>
            <div className="cp-kv"><span>Demande d'origine</span><strong>{mission.requestReference || mission.requestPublicId || '—'}</strong></div>
            <div className="cp-kv"><span>Prestataire</span><strong>{providerName}</strong></div>
            <div className="cp-kv"><span>Lieu d'intervention</span><strong>{mission.location || 'À confirmer'}</strong></div>
            <div className="cp-kv"><span>Début</span><strong>{mission.startDate ? formatDate(mission.startDate) : 'À planifier'}</strong></div>
            <div className="cp-kv"><span>Fin</span><strong>{mission.endDate ? formatDate(mission.endDate) : 'À planifier'}</strong></div>
            <div className="cp-kv"><span>Créée le</span><strong>{formatDateTime(mission.createdAt)}</strong></div>
            <div className="cp-form-section" style={{ marginTop: 8 }}>
              <h3>Description de la prestation</h3>
              <p style={{ fontSize: 13.2, color: 'var(--cp-ink-soft)', whiteSpace: 'pre-wrap' }}>{mission.description || order?.content?.service?.description || 'La description figure dans l’ordre de mission.'}</p>
            </div>
          </CPanel>

          <CPanel title="Conditions financières" subtitle="Montants figés à la création de la mission.">
            <div className="cp-kv"><span>Montant de la mission</span><strong>{formatFcfa(mission.amount)}</strong></div>
            <div className="cp-kv"><span>Commission ALL BUSINESS</span><strong>{mission.commissionRatePct} %</strong></div>
            <div className="cp-kv"><span>Acompte requis</span><strong>{formatFcfa(mission.depositAmount)}</strong></div>
            <div className="cp-kv"><span>Total réglé</span><strong>{formatFcfa(paid)}</strong></div>
            <div className="cp-kv"><span>Solde restant</span><strong style={{ color: balance > 0 ? 'var(--cp-warn)' : 'var(--cp-ok)' }}>{formatFcfa(balance)}</strong></div>
            {mission.schedules?.length > 0 ? (
              <div className="cp-form-section">
                <h3>Échéancier</h3>
                {mission.schedules.map((s) => (
                  <div key={s.id} className="cp-kv"><span>{s.label || s.kind}</span><strong>{formatFcfa(s.amount)}</strong></div>
                ))}
              </div>
            ) : null}
            <CAlert kind="info">
              Les règlements MTN Mobile Money et Airtel Money sont enregistrés par l'agent financier ; chaque paiement confirmé produit un reçu PDF vérifiable.
            </CAlert>
          </CPanel>

          <CPanel title="Paiements et reçus" subtitle="Historique financier de cette mission.">
            {payments.length === 0 ? <CEmpty icon={Wallet}>Aucun paiement enregistré pour cette mission.</CEmpty> : (
              <div className="cp-table-wrap" style={{ boxShadow: 'none' }}>
                <table className="cp-table" style={{ minWidth: 560 }}>
                  <thead><tr><th>Référence</th><th>Montant</th><th>Moyen</th><th>Statut</th><th>Date</th></tr></thead>
                  <tbody>
                    {payments.map((p) => (
                      <tr key={p.publicId}>
                        <td className="is-ref">{p.internalReference || p.publicId}</td>
                        <td className="cp-money">{formatFcfa(p.amount)}</td>
                        <td>{p.method === 'mtn_momo' ? 'MTN Mobile Money' : p.method === 'airtel_money' ? 'Airtel Money' : p.method}</td>
                        <td><StatusBadge status={p.status} label={labelFor('payment', p.status)} /></td>
                        <td className="is-muted">{formatDate(p.createdAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {receipts.length > 0 ? (
              <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 7 }}>
                {receipts.map((r) => (
                  <div key={r.reference} style={{ display: 'flex', alignItems: 'center', gap: 9, padding: '9px 11px', border: '1px solid var(--cp-line)', borderRadius: 10 }}>
                    <ReceiptText size={15} />
                    <span style={{ flex: 1, fontSize: 12.6 }}>{r.reference}<small className="cp-hint" style={{ display: 'block' }}>{formatFcfa(r.amount)} · {formatDate(r.issuedAt)}</small></span>
                    <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" onClick={() => void downloadReceipt(r.reference)}>PDF</button>
                  </div>
                ))}
              </div>
            ) : null}
          </CPanel>
        </div>

        <div className="cp-stack">
          {canConfirm ? (
            <CPanel title="Confirmation attendue" subtitle="Validez l'exécution ou signalez un problème.">
              <p className="cp-hint" style={{ marginBottom: 12 }}>
                Le prestataire a signalé la fin de la prestation. Votre confirmation permet la clôture et le règlement du solde.
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <button type="button" className="cp-btn cp-btn--primary" onClick={() => { setNote(''); setConfirmOpen(true); }}><CheckCircle2 size={15} /> Confirmer l'exécution</button>
                <button type="button" className="cp-btn cp-btn--danger" onClick={() => { setNote(''); setIssueOpen(true); }}><AlertTriangle size={15} /> Signaler un problème</button>
              </div>
            </CPanel>
          ) : (
            <CPanel title="Suivi" subtitle="Étapes de la mission.">
              <ul className="cp-timeline">
                {(mission.history ?? []).slice(-6).map((h) => (
                  <li key={h.id}>
                    <strong>{labelFor('mission', h.toStatus)}</strong>
                    <small>{formatDateTime(h.createdAt)}</small>
                    {h.reason ? <p>{h.reason}</p> : null}
                  </li>
                ))}
                {(mission.history ?? []).length === 0 ? <li><strong>{labelFor('mission', mission.status)}</strong><small>{formatDateTime(mission.createdAt)}</small></li> : null}
              </ul>
            </CPanel>
          )}

          <CPanel title="Ordre de mission" subtitle="Document contractuel signé.">
            <div className="cp-row" style={{ marginBottom: 10 }}>
              <span className="cp-quick__icon" style={{ width: 42, height: 42 }}><FileText size={18} /></span>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 650, fontSize: 13 }}>Version {order?.version ?? 1}</div>
                <div className="cp-hint">{order?.sentAt ? `Envoyé le ${formatDate(order.sentAt)}` : 'En préparation'}</div>
              </div>
            </div>
            <div className="cp-kv"><span>Signé par l'agent</span><strong>{order?.agentSignerName || 'En attente'}</strong></div>
            <div className="cp-kv"><span>Signé par le prestataire</span><strong>{order?.providerSignerName || 'En attente'}</strong></div>
            <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" style={{ marginTop: 12 }} disabled={downloading} onClick={() => void downloadOrder()}>
              <Download size={14} /> Télécharger le PDF
            </button>
          </CPanel>
        </div>
      </div>

      <CModal
        open={confirmOpen}
        title="Confirmer l'exécution"
        subtitle="Votre validation clôture la prestation côté client."
        onClose={() => setConfirmOpen(false)}
        footer={<>
          <button type="button" className="cp-btn cp-btn--secondary" onClick={() => setConfirmOpen(false)}>Annuler</button>
          <button type="button" className="cp-btn cp-btn--primary" disabled={busy} onClick={() => void confirm('confirmed')}>{busy ? 'Envoi…' : 'Confirmer'}</button>
        </>}
      >
        <p className="cp-hint" style={{ marginBottom: 10 }}>Vous pouvez ajouter une appréciation ou une précision (facultatif).</p>
        <textarea className="cp-textarea" rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Prestation conforme, remarques éventuelles…" />
      </CModal>

      <CModal
        open={issueOpen}
        title="Signaler un problème"
        subtitle="L'agent responsable et le prestataire seront informés."
        onClose={() => setIssueOpen(false)}
        footer={<>
          <button type="button" className="cp-btn cp-btn--secondary" onClick={() => setIssueOpen(false)}>Annuler</button>
          <button type="button" className="cp-btn cp-btn--danger" disabled={busy || note.trim().length < 5} onClick={() => void confirm('issue')}>{busy ? 'Envoi…' : 'Signaler'}</button>
        </>}
      >
        <label className="cp-field">
          <span>Décrivez le problème *</span>
          <textarea className="cp-textarea" rows={4} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Prestation incomplète, retard, malfaçon, document manquant…" />
        </label>
      </CModal>
    </>
  );
}
