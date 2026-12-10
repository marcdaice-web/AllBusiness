// Rémunérations et reversements — montants réels issus des missions et des
// reversements préparés par le responsable financier.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Banknote, Clock3, Download, TrendingUp, Wallet } from 'lucide-react';
import { ApiError } from '../../api/client';
import { payoutsApi, receiptsApi, missionsApi, type MissionDetail, type PayoutItem } from '../../api/endpoints';
import { Alert, Badge, Button, PageHeader, Spinner } from '../../components/ui';
import { formatDate, formatFcfa, statusLabel } from '../../common/format';
import './prestataire.css';

const EARNED = ['completed', 'closed', 'awaiting_client_confirmation', 'evidence_submitted'];

export function ProviderEarningsPage() {
  const [missions, setMissions] = useState<MissionDetail[]>([]);
  const [payouts, setPayouts] = useState<PayoutItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [downloading, setDownloading] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [missionRes, payoutRes] = await Promise.all([
        missionsApi.list().catch(() => [] as MissionDetail[]),
        payoutsApi.list().catch(() => [] as PayoutItem[]),
      ]);
      setMissions(Array.isArray(missionRes) ? missionRes : missionRes.items ?? []);
      setPayouts(
        (Array.isArray(payoutRes) ? payoutRes : payoutRes.items ?? [])
          .slice()
          .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)),
      );
      setError('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Vos rémunérations sont indisponibles.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (!info) return; const t = window.setTimeout(() => setInfo(''), 2000); return () => window.clearTimeout(t); }, [info]);

  const totals = useMemo(() => {
    const netOf = (m: MissionDetail) =>
      Number(m.commission?.estimatedProviderNet ?? m.amount - Math.round((m.amount * m.commissionRatePct) / 100));
    const expected = missions
      .filter((m) => !['refused', 'cancelled'].includes(m.status))
      .reduce((sum, m) => sum + netOf(m), 0);
    const earned = missions.filter((m) => EARNED.includes(m.status)).reduce((sum, m) => sum + netOf(m), 0);
    const paid = payouts.filter((p) => p.status === 'paid').reduce((sum, p) => sum + Number(p.amount || 0), 0);
    const pending = payouts
      .filter((p) => !['paid', 'rejected', 'failed'].includes(p.status))
      .reduce((sum, p) => sum + Number(p.amount || 0), 0);
    const commission = missions
      .filter((m) => !['refused', 'cancelled'].includes(m.status))
      .reduce((sum, m) => sum + Number(m.commission?.estimatedCommission ?? Math.round((m.amount * m.commissionRatePct) / 100)), 0);
    return { expected, earned, paid, pending, commission, remaining: Math.max(0, earned - paid) };
  }, [missions, payouts]);

  const history = useMemo(() => {
    const operation = payouts.map((p) => ({
      key: `payout-${p.publicId}`,
      date: p.paidAt ?? p.createdAt,
      label: `Reversement · mission ${p.missionPublicId}`,
      detail: `Référence ${p.publicId}${p.receiptReference ? ` · reçu ${p.receiptReference}` : ''}`,
      amount: Number(p.amount || 0),
      status: statusLabel('payout', p.status),
      receipt: p.receiptReference ?? null,
    }));
    const missionsNet = missions
      .filter((m) => EARNED.includes(m.status))
      .map((m) => ({
        key: `mission-${m.publicId}`,
        date: m.createdAt,
        label: `Rémunération · mission ${m.publicId}`,
        detail: `${m.title || 'Prestation'} · commission ${m.commissionRatePct} %`,
        amount: Number(m.commission?.estimatedProviderNet ?? m.amount - Math.round((m.amount * m.commissionRatePct) / 100)),
        status: statusLabel('mission', m.status),
        receipt: null as string | null,
      }));
    return [...operation, ...missionsNet].sort((a, b) => (a.date < b.date ? 1 : -1));
  }, [missions, payouts]);

  const downloadReceipt = async (reference: string) => {
    setDownloading(reference);
    setInfo('');
    try {
      await receiptsApi.downloadPdf(reference);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Reçu indisponible.');
    } finally {
      setDownloading(null);
    }
  };

  if (loading) return <Spinner label="Chargement de vos rémunérations…" />;

  return (
    <div className="pv-page">
      <PageHeader
        title="Rémunérations et reversements"
        subtitle="Vos montants attendus, vos reversements effectués ou en attente et l’historique financier de vos missions."
      >
        <Link to="/recus"><Button variant="secondary">Reçu <ArrowRight size={14} color="#000000" /></Button></Link>
      </PageHeader>

      {error ? <Alert kind="error">{error}</Alert> : null}
      {info ? <Alert kind="success">{info}</Alert> : null}

      <div className="pv-stats">
        <div className="pv-stat" style={{ cursor: 'default' }}>
          <span className="pv-stat__top"><span className="pv-stat__icon"><TrendingUp size={17} /></span></span>
          <span className="pv-stat__value">{formatFcfa(totals.expected)}</span>
          <span className="pv-stat__label">Rémunérations attendues</span>
          <span className="pv-stat__foot">Net de commission, hors missions rejetées</span>
        </div>
        <div className="pv-stat" style={{ cursor: 'default' }}>
          <span className="pv-stat__top"><span className="pv-stat__icon"><Wallet size={17} /></span></span>
          <span className="pv-stat__value">{formatFcfa(totals.paid)}</span>
          <span className="pv-stat__label">Reversements effectués</span>
          <span className="pv-stat__foot">Confirmés et payés</span>
        </div>
        <div className="pv-stat" style={{ cursor: 'default' }}>
          <span className="pv-stat__top"><span className="pv-stat__icon"><Clock3 size={17} /></span></span>
          <span className="pv-stat__value">{formatFcfa(totals.pending)}</span>
          <span className="pv-stat__label">Reversements en attente</span>
          <span className="pv-stat__foot">Préparation ou validation financière</span>
        </div>
        <div className="pv-stat" style={{ cursor: 'default' }}>
          <span className="pv-stat__top"><span className="pv-stat__icon"><Banknote size={17} /></span></span>
          <span className="pv-stat__value">{formatFcfa(totals.commission)}</span>
          <span className="pv-stat__label">Commission ALL BUSINESS</span>
          <span className="pv-stat__foot">Retenue sur les missions acceptées</span>
        </div>
      </div>

      <section className="pv-card">
        <div className="pv-card__head"><h2>Reversements</h2><small>{payouts.length} opération(s)</small></div>
        {payouts.length === 0 ? (
          <div className="pv-empty">Aucun reversement préparé pour le moment. Ils apparaîtront dès la clôture financière de vos missions.</div>
        ) : (
          <div className="pv-table-wrap">
            <table className="pv-table">
              <thead>
                <tr>
                  <th scope="col">Référence</th>
                  <th scope="col">Mission</th>
                  <th scope="col">Montant</th>
                  <th scope="col">Statut</th>
                  <th scope="col">Date</th>
                  <th scope="col">Reçu</th>
                </tr>
              </thead>
              <tbody>
                {payouts.map((p) => (
                  <tr key={p.publicId}>
                    <td data-label="Référence" className="pv-td-main"><span className="pv-ref">{p.publicId}</span></td>
                    <td data-label="Mission"><Link className="pv-action" to={`/missions/${p.missionPublicId}`}>{p.missionPublicId}</Link></td>
                    <td data-label="Montant"><strong>{formatFcfa(p.amount)}</strong></td>
                    <td data-label="Statut"><Badge status={p.status} label={statusLabel('payout', p.status)} /></td>
                    <td data-label="Date">{formatDate(p.paidAt ?? p.createdAt)}</td>
                    <td data-label="Reçu" className="pv-td-actions">
                      {p.receiptReference ? (
                        <button type="button" className="pv-action" disabled={downloading === p.receiptReference} onClick={() => void downloadReceipt(p.receiptReference!)}>
                          <Download size={13} /> {downloading === p.receiptReference ? '…' : 'PDF'}
                        </button>
                      ) : <span className="pv-muted">—</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="pv-card">
        <div className="pv-card__head"><h2>Historique des opérations financières</h2><small>Rémunérations et reversements</small></div>
        {history.length === 0 ? (
          <div className="pv-empty">Aucune opération financière enregistrée.</div>
        ) : (
          <div className="pv-activity">
            {history.slice(0, 40).map((row) => (
              <div className="pv-activity__item" key={row.key}>
                <span className="pv-activity__icon"><Wallet size={14} /></span>
                <div className="pv-activity__body">
                  <b>{row.label}</b>
                  <small>{formatDate(row.date)} · {row.detail}</small>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <strong style={{ color: 'var(--cl-ink)', whiteSpace: 'nowrap' }}>{formatFcfa(row.amount)}</strong>
                  <div className="pv-muted">{row.status}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <p className="pv-muted">
        Les montants proviennent des missions et des reversements réels enregistrés par ALL BUSINESS.
        Le solde restant à percevoir est estimé à {formatFcfa(totals.remaining)}.
      </p>
    </div>
  );
}
