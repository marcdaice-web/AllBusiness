// Paiements et finances — conditions financières, soldes, transactions, reçus PDF et
// demande de règlement MTN Mobile Money / Airtel Money auprès de l'agent financier.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Download, ReceiptText, Smartphone, Wallet } from 'lucide-react';
import {
  missionsApi,
  paymentsApi,
  receiptsApi,
  supportApi,
  type MissionDetail,
  type PaymentItem,
  type ReceiptItem,
} from '../../api/endpoints';
import { ReceiptModel } from '../../components/receipts/ReceiptModel';
import {
  CAlert,
  CEmpty,
  CModal,
  CPageHead,
  CPanel,
  CSpinner,
  CStat,
  StatusBadge,
  errorMessage,
  formatDateTime,
  formatFcfa,
  labelFor,
} from './client-ui';

const CONFIRMED = ['confirmed', 'reconciled'];

export function ClientPaymentsPage() {
  const navigate = useNavigate();
  const [missions, setMissions] = useState<MissionDetail[]>([]);
  const [payments, setPayments] = useState<PaymentItem[]>([]);
  const [receipts, setReceipts] = useState<ReceiptItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [downloading, setDownloading] = useState('');
  const [modelOpen, setModelOpen] = useState(false);
  const [requestOpen, setRequestOpen] = useState(false);
  const [requestMission, setRequestMission] = useState<MissionDetail | null>(null);
  const [requestForm, setRequestForm] = useState({ method: 'MTN', phone: '', amount: '', note: '' });
  const [sending, setSending] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [misRes, payRes, recRes] = await Promise.all([
        missionsApi.list({ page: 1, pageSize: 100 }),
        paymentsApi.list({ page: 1, pageSize: 100 }),
        receiptsApi.list({ page: 1, pageSize: 100 }),
      ]);
      setMissions(Array.isArray(misRes) ? misRes : misRes.items ?? []);
      setPayments(Array.isArray(payRes) ? payRes : payRes.items ?? []);
      setReceipts(Array.isArray(recRes) ? recRes : recRes.items ?? []);
      setError('');
    } catch (err) {
      setError(errorMessage(err, 'Vos informations financières sont momentanément indisponibles.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const summary = useMemo(() => {
    const paid = payments.filter((p) => CONFIRMED.includes(p.status)).reduce((s, p) => s + Number(p.amount || 0), 0);
    const pending = payments.filter((p) => ['initiated', 'pending'].includes(p.status)).reduce((s, p) => s + Number(p.amount || 0), 0);
    const paidByMission = new Map<string, number>();
    for (const p of payments.filter((x) => CONFIRMED.includes(x.status) && x.missionPublicId)) {
      paidByMission.set(p.missionPublicId!, (paidByMission.get(p.missionPublicId!) ?? 0) + Number(p.amount || 0));
    }
    const balances = missions
      .filter((m) => !['closed', 'cancelled', 'refused'].includes(m.status))
      .map((m) => ({ mission: m, balance: Math.max(0, Number(m.amount || 0) - (paidByMission.get(m.publicId) ?? 0)) }));
    const due = balances.reduce((s, b) => s + b.balance, 0);
    const deposits = missions.filter((m) => Number(m.depositAmount) > 0 && !['closed', 'cancelled'].includes(m.status)).reduce((s, m) => s + Number(m.depositAmount || 0), 0);
    return { paid, pending, due, deposits, balances };
  }, [payments, missions]);

  const downloadReceipt = async (reference: string) => {
    setDownloading(reference);
    setInfo('');
    try {
      await receiptsApi.downloadPdf(reference);
    } catch (err) {
      setInfo(errorMessage(err, 'Le reçu est indisponible.'));
    } finally {
      setDownloading('');
    }
  };

  const openRequest = (mission: MissionDetail) => {
    const balance = summary.balances.find((b) => b.mission.publicId === mission.publicId)?.balance ?? Number(mission.amount || 0);
    setRequestMission(mission);
    setRequestForm({ method: 'MTN', phone: '', amount: String(Math.round(balance)), note: '' });
    setRequestOpen(true);
  };

  const sendRequest = async () => {
    if (!requestMission) return;
    setSending(true);
    setError('');
    try {
      const methodLabel = requestForm.method === 'MTN' ? 'MTN Mobile Money' : 'Airtel Money';
      await supportApi.createConversation({
        subject: `Règlement ${methodLabel} — mission ${requestMission.publicId}`,
        missionPublicId: requestMission.publicId,
        initialMessage:
          `Demande de règlement ${methodLabel}.\n` +
          `Montant proposé : ${formatFcfa(Number(requestForm.amount || 0))}.\n` +
          `Téléphone : ${requestForm.phone || 'à préciser'}.\n` +
          (requestForm.note ? `Précision : ${requestForm.note}` : ''),
      });
      setRequestOpen(false);
      setInfo('Votre demande de règlement a été transmise à l’agent financier. Suivez la conversation dans la messagerie.');
      navigate('/espace-client/messages');
    } catch (err) {
      setError(errorMessage(err, 'La demande de règlement n’a pas pu être transmise.'));
    } finally {
      setSending(false);
    }
  };

  if (loading) return <CSpinner label="Chargement de vos finances…" />;

  return (
    <>
      <CPageHead
        eyebrow="Finances"
        title="Paiements et finances"
        subtitle="Montants convenus, acomptes, règlements effectués et soldes restants. Chaque paiement confirmé produit un reçu vérifiable."
        actions={<button type="button" className="cp-btn cp-btn--secondary" onClick={() => navigate('/espace-client/missions')}>Mes missions <ArrowRight size={15} /></button>}
      />

      {error ? <CAlert kind="error">{error}</CAlert> : null}
      {info ? <CAlert kind={info.includes('indisponible') ? 'error' : 'success'}>{info}</CAlert> : null}

      <div className="cp-stats" style={{ marginBottom: 18 }}>
        <CStat icon={Wallet} label="Total réglé" value={formatFcfa(summary.paid)} foot="Paiements confirmés" tone="ok" tag="Confirmé" />
        <CStat icon={ReceiptText} label="Solde restant" value={formatFcfa(summary.due)} foot="Missions en cours" tone="warn" />
        <CStat icon={Smartphone} label="En attente de validation" value={formatFcfa(summary.pending)} foot="Opérations déclarées" />
        <CStat icon={ReceiptText} label="Reçus disponibles" value={receipts.length} foot="PDF téléchargeables" tone="accent" />
      </div>

      <div className="cp-detail-grid">
        <div className="cp-stack">
          <CPanel title="Situation par mission" subtitle="Montants, acomptes et soldes restants.">
            {summary.balances.length === 0 ? <CEmpty icon={Wallet}>Aucune mission financière en cours.</CEmpty> : (
              <div className="cp-table-wrap" style={{ boxShadow: 'none' }}>
                <table className="cp-table" style={{ minWidth: 720 }}>
                  <thead><tr><th>Mission</th><th>Montant</th><th>Commission</th><th>Acompte</th><th>Réglé</th><th>Solde</th><th>Action</th></tr></thead>
                  <tbody>
                    {summary.balances.map(({ mission, balance }) => {
                      const paid = summary.balances ? Number(mission.amount || 0) - balance : 0;
                      return (
                        <tr key={mission.publicId}>
                          <td><button type="button" className="cp-link" onClick={() => navigate(`/espace-client/missions/${mission.publicId}`)}>{mission.publicId}</button><div className="cp-hint">{mission.title || 'Prestation'}</div></td>
                          <td className="cp-money">{formatFcfa(mission.amount)}</td>
                          <td className="is-muted">{mission.commissionRatePct} %</td>
                          <td className="cp-money">{formatFcfa(mission.depositAmount)}</td>
                          <td className="cp-money">{formatFcfa(paid)}</td>
                          <td className="cp-money" style={{ color: balance > 0 ? 'var(--cp-warn)' : 'var(--cp-ok)' }}>{formatFcfa(balance)}</td>
                          <td><button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" onClick={() => openRequest(mission)}>Régler</button></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </CPanel>

          <CPanel title="Historique des transactions" subtitle="Paiements enregistrés sur vos dossiers.">
            {payments.length === 0 ? <CEmpty icon={ReceiptText}>Aucune transaction enregistrée.</CEmpty> : (
              <>
                <div className="cp-table-wrap" style={{ boxShadow: 'none' }}>
                  <table className="cp-table" style={{ minWidth: 680 }}>
                    <thead><tr><th>Référence</th><th>Mission</th><th>Montant</th><th>Moyen</th><th>Statut</th><th>Date</th><th>Justificatif</th></tr></thead>
                    <tbody>
                      {payments.map((p) => {
                        const receipt = receipts.find((r) => r.reference === p.receiptReference);
                        return (
                          <tr key={p.publicId}>
                            <td className="is-ref">{p.internalReference || p.publicId}</td>
                            <td className="is-muted">{p.missionPublicId || '—'}</td>
                            <td className="cp-money">{formatFcfa(p.amount)}</td>
                            <td>{p.method === 'mtn_momo' ? 'MTN MoMo' : p.method === 'airtel_money' ? 'Airtel Money' : p.method}</td>
                            <td><StatusBadge status={p.status} label={labelFor('payment', p.status)} /></td>
                            <td className="is-muted">{formatDateTime(p.createdAt)}</td>
                            <td>{receipt ? <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" disabled={downloading === receipt.reference} onClick={() => void downloadReceipt(receipt.reference)}><Download size={13} /> PDF</button> : <span className="cp-hint">—</span>}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <div className="cp-mobile-card" style={{ marginTop: 10 }}>
                  <p className="cp-hint">Faites défiler le tableau pour consulter toutes les transactions.</p>
                </div>
              </>
            )}
          </CPanel>
        </div>

        <div className="cp-stack">
          <CPanel title="Moyens de paiement" subtitle="Selon les intégrations disponibles.">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="cp-row" style={{ gap: 10 }}>
                <span className="cp-quick__icon" style={{ width: 38, height: 38 }}><Smartphone size={17} /></span>
                <div style={{ flex: 1 }}><strong style={{ fontSize: 13 }}>MTN Mobile Money</strong><div className="cp-hint">Déclaration et confirmation par l'agent financier.</div></div>
                <span className="cp-badge cp-badge--success">Disponible</span>
              </div>
              <div className="cp-row" style={{ gap: 10 }}>
                <span className="cp-quick__icon" style={{ width: 38, height: 38 }}><Smartphone size={17} /></span>
                <div style={{ flex: 1 }}><strong style={{ fontSize: 13 }}>Airtel Money</strong><div className="cp-hint">Déclaration et confirmation par l'agent financier.</div></div>
                <span className="cp-badge cp-badge--success">Disponible</span>
              </div>
              <CAlert kind="info">Aucun débit automatique : le montant, la commission et le solde sont affichés avant toute confirmation. La validation est effectuée par un agent habilité.</CAlert>
              <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" onClick={() => {
                const first = summary.balances[0]?.mission;
                if (first) openRequest(first);
                else setError('Aucune mission ouverte pour un règlement.');
              }}>Demander un règlement</button>
            </div>
          </CPanel>

          <CPanel
            title="Reçus de paiement"
            subtitle="Justificatifs PDF vérifiables."
            action={<button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => setModelOpen(true)}>Modèle</button>}
          >
            {receipts.length === 0 ? <CEmpty icon={ReceiptText}>Aucun reçu pour le moment.</CEmpty> : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {receipts.map((r) => (
                  <div key={r.reference} style={{ display: 'flex', alignItems: 'center', gap: 9, padding: '10px 11px', border: '1px solid var(--cp-line)', borderRadius: 10 }}>
                    <ReceiptText size={16} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 12.6, fontWeight: 650 }}>{r.reference}</div>
                      <div className="cp-hint">{formatFcfa(r.amount)} · {formatDateTime(r.issuedAt)}</div>
                    </div>
                    <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" disabled={downloading === r.reference} onClick={() => void downloadReceipt(r.reference)}>
                      <Download size={14} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </CPanel>
        </div>
      </div>

      <CModal open={modelOpen} title="Modèle de reçu" onClose={() => setModelOpen(false)}>
        <p className="cp-hint" style={{ marginBottom: 12 }}>
          Aperçu réel du reçu remis pour chaque paiement confirmé. Les informations affichées ici sont celles d’un exemple.
        </p>
        <ReceiptModel />
        <div style={{ marginTop: 12, textAlign: 'right' }}>
          <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" onClick={() => setModelOpen(false)}>Fermer</button>
        </div>
      </CModal>

      <CModal
        open={requestOpen}
        title="Demander un règlement"
        subtitle={requestMission ? `Mission ${requestMission.publicId}` : undefined}
        onClose={() => setRequestOpen(false)}
        footer={<>
          <button type="button" className="cp-btn cp-btn--secondary" onClick={() => setRequestOpen(false)}>Annuler</button>
          <button type="button" className="cp-btn cp-btn--primary" disabled={sending || !requestForm.amount || !requestForm.phone} onClick={() => void sendRequest()}>{sending ? 'Envoi…' : 'Transmettre la demande'}</button>
        </>}
      >
        <CAlert kind="info">
          Aucun débit n'est effectué depuis cette page. L'agent financier vérifie le montant, la commission et confirme le paiement avant émission du reçu.
        </CAlert>
        <div className="cp-form-grid">
          <label className="cp-field">
            <span>Moyen de paiement *</span>
            <select className="cp-select" value={requestForm.method} onChange={(e) => setRequestForm({ ...requestForm, method: e.target.value })}>
              <option value="MTN">MTN Mobile Money</option>
              <option value="AIRTEL">Airtel Money</option>
            </select>
          </label>
          <label className="cp-field">
            <span>Montant à régler (FCFA) *</span>
            <input type="number" className="cp-input" value={requestForm.amount} onChange={(e) => setRequestForm({ ...requestForm, amount: e.target.value })} />
          </label>
        </div>
        <label className="cp-field">
          <span>Numéro Mobile Money *</span>
          <input className="cp-input" value={requestForm.phone} onChange={(e) => setRequestForm({ ...requestForm, phone: e.target.value })} placeholder="+242 06 000 00 00" />
        </label>
        {requestMission ? (
          <div className="cp-kv"><span>Solde de la mission</span><strong>{formatFcfa(summary.balances.find((b) => b.mission.publicId === requestMission.publicId)?.balance ?? requestMission.amount)}</strong></div>
        ) : null}
        <label className="cp-field" style={{ marginTop: 10 }}>
          <span>Précision (facultatif)</span>
          <textarea className="cp-textarea" rows={2} value={requestForm.note} onChange={(e) => setRequestForm({ ...requestForm, note: e.target.value })} placeholder="Référence de transaction, disponibilité…" />
        </label>
      </CModal>
    </>
  );
}
