// Reversements à valider — paiements sortants destinés aux prestataires et aux
// vendeurs. Examen des montants, commissions et bénéficiaires, approbation ou
// rejet motivé, puis suivi de l'exécution effective du reversement.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, ClipboardCheck, Eye, Wallet, XCircle } from 'lucide-react';
import { ApiError } from '../../api/client';
import { payoutsApi, type PayoutItem } from '../../api/endpoints';
import { useAuth } from '../../auth/AuthContext';
import { formatDateTime } from '../../common/format';
import { AgentEmpty, AgentNoResult, AgentSpinner, StatusPill } from '../agent-centre-appel/agent-ui';
import {
  asList,
  FinanceBadges,
  FinanceFilters,
  FinancePageHead,
  money,
  statusLabel,
  text,
  type FinanceBadgeItem,
} from './finance-shared';
import '../../features/operations-manager/operations-manager.css';

type PayoutFilter = 'pending' | 'examining' | 'approved' | 'to_pay' | 'paid' | 'rejected';

const FILTER_STATUSES: Record<PayoutFilter, string[]> = {
  pending: ['pending_validation'],
  examining: ['pending_validation'],
  approved: ['approved', 'paid', 'executed'],
  to_pay: ['approved'],
  paid: ['paid', 'executed'],
  rejected: ['rejected', 'failed'],
};

export function FinancePayoutsPage() {
  const { can } = useAuth();
  const [payouts, setPayouts] = useState<PayoutItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [section, setSection] = useState<PayoutFilter | 'all'>('all');
  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [period, setPeriod] = useState('all');
  const [detail, setDetail] = useState<PayoutItem | null>(null);
  const [decision, setDecision] = useState<PayoutItem | null>(null);
  const [action, setAction] = useState<'approve' | 'reject'>('approve');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState('');
  const [executing, setExecuting] = useState<PayoutItem | null>(null);
  const [execReference, setExecReference] = useState('');
  const [execError, setExecError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setPayouts(asList(await payoutsApi.list({ scope: 'all', page: 1, pageSize: 100 })));
      setError('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Reversements indisponibles.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 60000);
    return () => window.clearInterval(timer);
  }, [load]);

  const cutoff = useMemo(() => {
    if (period === 'all') return null;
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() - (Number(period) - 1));
    return date;
  }, [period]);

  const searched = useMemo(() => {
    const needle = appliedSearch.trim().toLowerCase();
    return payouts.filter((payout) => {
      if (cutoff && new Date(payout.createdAt) < cutoff) return false;
      if (!needle) return true;
      return `${payout.publicId} ${payout.missionPublicId} ${payout.providerPublicId} ${payout.method}`
        .toLowerCase()
        .includes(needle);
    });
  }, [payouts, appliedSearch, cutoff]);

  const counts = useMemo(() => {
    const pending = searched.filter((payout) => payout.status === 'pending_validation');
    const approved = searched.filter((payout) => payout.status === 'approved');
    const paid = searched.filter((payout) => ['paid', 'executed'].includes(payout.status));
    const rejected = searched.filter((payout) => ['rejected', 'failed'].includes(payout.status));
    return {
      pending: pending.length,
      examining: pending.filter((payout) => Boolean(payout.examinedAt)).length,
      approved: approved.length + paid.length,
      to_pay: approved.length,
      paid: paid.length,
      rejected: rejected.length,
    };
  }, [searched]);

  const matches = useCallback(
    (payout: PayoutItem, filter: PayoutFilter) => {
      if (filter === 'examining') return payout.status === 'pending_validation' && Boolean(payout.examinedAt);
      return FILTER_STATUSES[filter].includes(payout.status);
    },
    [],
  );

  const visible = useMemo(
    () => (section === 'all' ? searched : searched.filter((payout) => matches(payout, section))),
    [searched, section, matches],
  );

  const badges: FinanceBadgeItem[] = [
    { key: 'pending', label: 'Demandes de reversement reçues', value: counts.pending, tone: 'warning' },
    { key: 'examining', label: 'Reversements en cours d’examen', value: counts.examining, tone: 'info' },
    { key: 'approved', label: 'Reversements approuvés', value: counts.approved, tone: 'success' },
    { key: 'to_pay', label: 'Reversements à effectuer', value: counts.to_pay, tone: 'warning' },
    { key: 'paid', label: 'Reversements effectués', value: counts.paid, tone: 'success' },
    { key: 'rejected', label: 'Reversements rejetés', value: counts.rejected, tone: 'danger' },
  ];

  const openDecision = (payout: PayoutItem, next: 'approve' | 'reject') => {
    setDecision(payout);
    setAction(next);
    setReason('');
    setError('');
  };

  const submitDecision = async () => {
    if (!decision) return;
    if (action === 'reject' && !reason.trim()) {
      setError('Un motif est obligatoire pour rejeter un reversement.');
      return;
    }
    setBusy(decision.publicId);
    setError('');
    setNotice('');
    try {
      await payoutsApi.validate(decision.publicId, action, action === 'reject' ? reason.trim() : undefined);
      setNotice(action === 'approve' ? 'Reversement approuvé.' : 'Reversement rejeté avec motif.');
      setDecision(null);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Décision refusée.');
    } finally {
      setBusy('');
    }
  };

  const examine = async (payout: PayoutItem) => {
    setBusy(`${payout.publicId}-examine`);
    setError('');
    setNotice('');
    try {
      await payoutsApi.examine(payout.publicId);
      setNotice('Reversement en cours d’examen.');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Examen impossible.');
    } finally {
      setBusy('');
    }
  };

  const openExecute = (payout: PayoutItem) => {
    setExecuting(payout);
    setExecReference('');
    setExecError('');
  };

  const submitExecute = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!executing) return;
    if (!execReference.trim()) {
      setExecError('Indiquez la référence de transaction du paiement effectué.');
      return;
    }
    setBusy(executing.publicId);
    setExecError('');
    try {
      await payoutsApi.pay(executing.publicId, execReference.trim());
      setNotice('Paiement effectué confirmé avec sa référence de transaction.');
      setExecuting(null);
      await load();
    } catch (err) {
      setExecError(err instanceof ApiError ? err.message : 'Exécution refusée.');
    } finally {
      setBusy('');
    }
  };

  return (
    <>
      <FinancePageHead
        title="Reversements à valider"
        subtitle="Paiements sortants destinés aux prestataires et aux vendeurs : montant, commission et bénéficiaire vérifiés avant approbation, puis suivi de l’exécution."
      />

      {error ? <div className="cp-alert cp-alert--error">{error}</div> : null}
      {notice ? <div className="cp-alert cp-alert--success">{notice}</div> : null}

      <FinanceBadges
        items={badges}
        active={section}
        onSelect={(key) => setSection(section === key ? 'all' : (key as PayoutFilter))}
        ariaLabel="États des reversements"
      />

      <FinanceFilters
        search={search}
        onSearch={setSearch}
        onApply={() => setAppliedSearch(search)}
        onReset={() => {
          setSearch('');
          setAppliedSearch('');
          setSection('all');
          setPeriod('all');
        }}
        placeholder="Référence, mission, bénéficiaire…"
      >
        <label className="cp-field">
          <span>Statut</span>
          <select
            className="cp-select"
            value={section}
            onChange={(event) => setSection(event.target.value as PayoutFilter | 'all')}
          >
            <option value="all">Tous les statuts</option>
            <option value="pending">Demandes reçues</option>
            <option value="examining">En cours d’examen</option>
            <option value="approved">Approuvés</option>
            <option value="to_pay">À effectuer</option>
            <option value="paid">Effectués</option>
            <option value="rejected">Rejetés</option>
          </select>
        </label>
        <label className="cp-field">
          <span>Période</span>
          <select className="cp-select" value={period} onChange={(event) => setPeriod(event.target.value)}>
            <option value="all">Toutes les périodes</option>
            <option value="7">7 derniers jours</option>
            <option value="30">30 derniers jours</option>
            <option value="90">90 derniers jours</option>
          </select>
        </label>
      </FinanceFilters>

      {loading ? <AgentSpinner label="Chargement des reversements…" /> : null}
      {!loading && searched.length === 0 ? (
        <AgentEmpty title="Aucun reversement" hint="Les reversements préparés apparaîtront ici pour validation." />
      ) : null}
      {!loading && searched.length > 0 && visible.length === 0 ? <AgentNoResult /> : null}

      {!loading && visible.length > 0 ? (
        <div className="cp-table-wrap">
          <table className="cp-table ops-table">
            <thead>
              <tr>
                <th>Référence</th>
                <th>Bénéficiaire et type</th>
                <th>Mission / vente</th>
                <th>Montant brut</th>
                <th>Commission retenue</th>
                <th>Net à reverser</th>
                <th>Moyen</th>
                <th>Date de demande</th>
                <th>Statut</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((payout) => (
                <tr key={payout.publicId}>
                  <td className="is-strong" data-label="Référence">{payout.publicId}</td>
                  <td data-label="Bénéficiaire et type">
                    {text(payout.beneficiaryName ?? payout.providerPublicId)}
                    <div className="cp-hint">
                      {payout.beneficiaryType === 'vendeur' ? 'Vendeur' : 'Prestataire'}
                    </div>
                  </td>
                  <td data-label="Mission / vente">{text(payout.missionPublicId)}</td>
                  <td data-label="Montant brut">{money(Number(payout.amount ?? 0) + Number(payout.commissionAmount ?? 0))}</td>
                  <td data-label="Commission retenue">{money(payout.commissionAmount)}</td>
                  <td data-label="Net à reverser">{money(payout.amount)}</td>
                  <td className="is-muted" data-label="Moyen de paiement">{payout.method}</td>
                  <td className="is-muted" data-label="Date de demande">{formatDateTime(payout.createdAt)}</td>
                  <td data-label="Statut"><StatusPill status={payout.status} label={statusLabel(payout.status)} /></td>
                  <td data-label="Actions">
                    <div className="row-actions">
                      <button
                        type="button"
                        className="cp-icon-btn"
                        title="Consulter le reversement"
                        aria-label="Consulter le reversement"
                        onClick={() => setDetail(payout)}
                      >
                        <Eye size={15} />
                      </button>
                      {payout.status === 'pending_validation' && can('payout.validate') ? (
                        <>
                          {!payout.examinedAt ? (
                            <button
                              type="button"
                              className="cp-btn cp-btn--secondary cp-btn--sm"
                              disabled={busy === `${payout.publicId}-examine`}
                              onClick={() => void examine(payout)}
                            >
                              <ClipboardCheck size={14} /> Examiner
                            </button>
                          ) : null}
                          <button
                            type="button"
                            className="cp-btn cp-btn--primary cp-btn--sm"
                            onClick={() => openDecision(payout, 'approve')}
                          >
                            <CheckCircle2 size={14} /> Approuver
                          </button>
                          <button
                            type="button"
                            className="cp-btn cp-btn--danger cp-btn--sm"
                            onClick={() => openDecision(payout, 'reject')}
                          >
                            <XCircle size={14} /> Rejeter
                          </button>
                        </>
                      ) : null}
                      {payout.status === 'approved' && can('payout.pay') ? (
                        <button
                          type="button"
                          className="cp-btn cp-btn--primary cp-btn--sm"
                          disabled={busy === payout.publicId}
                          onClick={() => openExecute(payout)}
                        >
                          <Wallet size={14} /> Confirmer le paiement
                        </button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {detail ? (
        <div className="cp-modal-backdrop" role="presentation" onClick={() => setDetail(null)}>
          <div className="cp-modal" role="dialog" aria-modal="true" aria-label="Détail du reversement" onClick={(event) => event.stopPropagation()}>
            <div className="cp-modal__head">
              <div><h2>Reversement {detail.publicId}</h2><small>{formatDateTime(detail.createdAt)}</small></div>
              <button type="button" className="cp-modal__close" onClick={() => setDetail(null)} aria-label="Fermer">×</button>
            </div>
            <div className="cp-modal__body">
              <ul className="kv-list">
                <li><span>Bénéficiaire</span><strong>{text(detail.beneficiaryName ?? detail.providerPublicId)}</strong></li>
                <li><span>Type de bénéficiaire</span><strong>{detail.beneficiaryType === 'vendeur' ? 'Vendeur' : 'Prestataire'}</strong></li>
                <li><span>Mission</span><strong>{text(detail.missionPublicId)}</strong></li>
                <li><span>Montant brut</span><strong>{money(Number(detail.amount ?? 0) + Number(detail.commissionAmount ?? 0))}</strong></li>
                <li><span>Commission retenue</span><strong>{money(detail.commissionAmount)}</strong></li>
                <li><span>Net à reverser</span><strong>{money(detail.amount)}</strong></li>
                <li><span>Moyen de paiement</span><strong>{detail.method}</strong></li>
                <li><span>Statut</span><strong>{statusLabel(detail.status)}</strong></li>
                <li><span>Référence de transaction</span><strong>{text(detail.externalReference)}</strong></li>
                <li><span>Reçu</span><strong>{text(detail.receiptReference)}</strong></li>
              </ul>
            </div>
          </div>
        </div>
      ) : null}

      {decision ? (
        <div className="cp-modal-backdrop" role="presentation" onClick={() => setDecision(null)}>
          <div className="cp-modal" role="dialog" aria-modal="true" aria-label="Décision sur le reversement" onClick={(event) => event.stopPropagation()}>
            <div className="cp-modal__head">
              <div>
                <h2>{action === 'approve' ? 'Approuver le reversement' : 'Rejeter le reversement'}</h2>
                <small>{decision.publicId} · {money(decision.amount)}</small>
              </div>
              <button type="button" className="cp-modal__close" onClick={() => setDecision(null)} aria-label="Fermer">×</button>
            </div>
            <div className="cp-modal__body">
              <ul className="kv-list">
                <li><span>Bénéficiaire</span><strong>{text(decision.providerPublicId)}</strong></li>
                <li><span>Montant</span><strong>{money(decision.amount)}</strong></li>
                <li><span>Commission</span><strong>{money(decision.commissionAmount)}</strong></li>
              </ul>
              {action === 'reject' ? (
                <label className="cp-field" style={{ marginTop: 12 }}>
                  <span>Motif du rejet (obligatoire)</span>
                  <textarea
                    className="cp-input"
                    rows={3}
                    value={reason}
                    onChange={(event) => setReason(event.target.value)}
                    placeholder="Montant incohérent, bénéficiaire erroné, commission contestée…"
                  />
                </label>
              ) : (
                <p className="cp-hint">L’approbation ne réalise pas encore le paiement : l’exécution reste une étape distincte.</p>
              )}
              <div className="row-actions" style={{ marginTop: 12 }}>
                <button
                  type="button"
                  className={action === 'approve' ? 'cp-btn cp-btn--primary cp-btn--sm' : 'cp-btn cp-btn--danger cp-btn--sm'}
                  disabled={busy === decision.publicId}
                  onClick={() => void submitDecision()}
                >
                  {action === 'approve' ? 'Confirmer l’approbation' : 'Confirmer le rejet'}
                </button>
                <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => setDecision(null)}>
                  Annuler
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {executing ? (
        <div className="cp-modal-backdrop" role="presentation" onClick={() => setExecuting(null)}>
          <div className="cp-modal" role="dialog" aria-modal="true" aria-label="Confirmer le paiement effectué" onClick={(event) => event.stopPropagation()}>
            <div className="cp-modal__head">
              <div>
                <h2>Confirmer le paiement effectué</h2>
                <small>{executing.publicId} · {money(executing.amount)}</small>
              </div>
              <button type="button" className="cp-modal__close" onClick={() => setExecuting(null)} aria-label="Fermer">×</button>
            </div>
            <div className="cp-modal__body">
              <div className="cp-alert cp-alert--info">
                Un reversement approuvé n’est pas encore payé : confirmez ici l’exécution réelle auprès du prestataire.
              </div>
              {execError ? <div className="cp-alert cp-alert--error">{execError}</div> : null}
              <form onSubmit={submitExecute}>
                <label className="cp-field">
                  <span>Référence de transaction (obligatoire)</span>
                  <input
                    className="cp-input"
                    value={execReference}
                    onChange={(event) => setExecReference(event.target.value)}
                    placeholder="Ex. MTN-2026-000123, AIR-987654, virement BQ-1024"
                    required
                  />
                </label>
                <div className="row-actions" style={{ marginTop: 12 }}>
                  <button type="submit" className="cp-btn cp-btn--primary cp-btn--sm" disabled={busy === executing.publicId}>
                    <Wallet size={14} /> Confirmer le paiement
                  </button>
                  <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => setExecuting(null)}>
                    Annuler
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
