// Opérations à valider — réception des dossiers TRANSMIS par le responsable
// des opérations avant tout examen financier. Le responsable financier consulte
// le dossier, vérifie les montants, pièces et informations financières, puis
// valide, rejette avec motif ou retourne le dossier à l'agent du centre
// d'appels en cas d'anomalie. La validation d'un paiement et l'exécution d'un reversement sont
// des décisions distinctes : aucun paiement ne parvient ici sans dossier transmis.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CheckCircle2, ClipboardCheck, Download, Eye, FileSignature, FileText, RotateCcw, XCircle } from 'lucide-react';
import { apiBlobUrl, ApiError } from '../../api/client';
import {
  missionsApi,
  paymentsApi,
  requestsApi,
  type MissionDetail,
  type PaymentItem,
  type RequestDetail,
  type RequestItem,
  type RequestWorkflow,
} from '../../api/endpoints';
import { useAuth } from '../../auth/AuthContext';
import { formatDate, formatDateTime, statusLabel as requestStatusLabel } from '../../common/format';
import { AgentEmpty, AgentNoResult, AgentSpinner, StatusPill } from '../agent-centre-appel/agent-ui';
import { SignaturePad } from '../prestataire/SignaturePad';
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

interface DossierRow {
  request: RequestItem;
  workflow: RequestWorkflow | null;
}

type DossierCategory = 'received' | 'examining' | 'awaiting' | 'validated' | 'refused';
type DossierFilter = DossierCategory | 'payment_pending' | 'payment_confirmed' | 'payment_rejected';

const STAGE_ORDER = ['agent_review', 'ops_review', 'finance_review'];

const ACTION_LABELS: Record<string, string> = {
  transmit: 'Transmission',
  validate: 'Validation',
  reject: 'Rejet',
  return: 'Retour pour correction',
  examine: 'Examen financier ouvert',
};

function categoryOf(row: DossierRow): DossierCategory {
  const workflow = row.workflow;
  if (!workflow) return 'awaiting';
  if (workflow.rejected || workflow.steps.some((step) => step.action === 'return')) return 'refused';
  if (workflow.nextStage === 'finance_review') return workflow.examining ? 'examining' : 'received';
  if (!workflow.nextStage) return 'validated';
  return 'awaiting';
}

function latestOrder(mission: MissionDetail) {
  return [...(mission.orders ?? [])].sort((a, b) => b.version - a.version)[0] ?? null;
}

export function FinanceOperationsPage() {
  const { can } = useAuth();
  const [params, setParams] = useSearchParams();
  const [rows, setRows] = useState<DossierRow[]>([]);
  const [payments, setPayments] = useState<PaymentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [category, setCategory] = useState<DossierFilter | 'all'>('awaiting');
  const [period, setPeriod] = useState('all');

  const [selected, setSelected] = useState<DossierRow | null>(null);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [returnOpen, setReturnOpen] = useState(false);
  const [detail, setDetail] = useState<RequestDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState('');
  const [orderRows, setOrderRows] = useState<MissionDetail[]>([]);
  const [orderDecision, setOrderDecision] = useState<{ mission: MissionDetail; action: 'approve' | 'reject' } | null>(null);
  const [orderSigner, setOrderSigner] = useState('');
  const [orderSignature, setOrderSignature] = useState<string | null>(null);
  const [orderReason, setOrderReason] = useState('');
  const [orderPdfUrl, setOrderPdfUrl] = useState('');
  const [orderLoading, setOrderLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [requestRes, paymentRes, missionRes] = await Promise.all([
        requestsApi.list({ page: 1, pageSize: 100 }),
        paymentsApi.list({ scope: 'all', page: 1, pageSize: 100 }).catch(() => null),
        missionsApi.list({ scope: 'all', page: 1, pageSize: 100 }).catch(() => null),
      ]);
      setPayments(asList(paymentRes));
      setOrderRows(
        asList(missionRes)
          .filter((mission) => {
            const order = latestOrder(mission);
            return Boolean(order?.financeSubmittedAt && !order.financeDecision);
          }),
      );
      const requests = asList(requestRes)
        .slice()
        .sort((a, b) => new Date(b.updatedAt ?? b.createdAt).getTime() - new Date(a.updatedAt ?? a.createdAt).getTime())
        .slice(0, 60);
      const workflows = await Promise.all(
        requests.map((request) => requestsApi.getWorkflow(request.publicId).catch(() => null)),
      );
      setRows(requests.map((request, index) => ({ request, workflow: workflows[index] })));
      setError('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Dossiers indisponibles.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    return () => {
      if (orderPdfUrl) URL.revokeObjectURL(orderPdfUrl);
    };
  }, [orderPdfUrl]);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 60000);
    return () => window.clearInterval(timer);
  }, [load]);

  // Les messages de confirmation disparaissent automatiquement après 2 secondes.
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 2000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const openDossier = useCallback(async (row: DossierRow) => {
    setSelected(row);
    setNote('');
    setDetail(null);
    setDetailLoading(true);
    try {
      setDetail(await requestsApi.get(row.request.publicId));
    } catch {
      setDetail(null);
    } finally {
      setDetailLoading(false);
    }
  }, []);

  // Examiner : le dossier passe « En cours d’examen » puis son espace s’ouvre.
  const startExamining = async (row: DossierRow) => {
    if (!row.workflow || row.workflow.examining) {
      void openDossier(row);
      return;
    }
    setBusy(`${row.request.publicId}-examine`);
    setError('');
    setNotice('');
    try {
      await requestsApi.submitWorkflow(row.request.publicId, {
        stage: 'finance_review',
        action: 'examine',
      });
      setNotice('Dossier ouvert à l’examen. Vérifiez les montants, justificatifs et paiements liés.');
      const workflow = await requestsApi.getWorkflow(row.request.publicId).catch(() => row.workflow);
      await load();
      void openDossier({ request: row.request, workflow: workflow ?? row.workflow });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Examen impossible.');
    } finally {
      setBusy('');
    }
  };

  // Lien direct depuis le tableau de bord ou la messagerie.
  useEffect(() => {
    const publicId = params.get('dossier');
    if (!publicId || loading) return;
    const row = rows.find((item) => item.request.publicId === publicId);
    if (row) void openDossier(row);
  }, [params, rows, loading, openDossier]);

  const closeDossier = () => {
    setSelected(null);
    setDetail(null);
    setNote('');
    if (params.has('dossier')) {
      const next = new URLSearchParams(params);
      next.delete('dossier');
      setParams(next, { replace: true });
    }
  };

  const cutoff = useMemo(() => {
    if (period === 'all') return null;
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() - (Number(period) - 1));
    return date;
  }, [period]);

  const searched = useMemo(() => {
    const needle = appliedSearch.trim().toLowerCase();
    return rows.filter((row) => {
      if (cutoff && new Date(row.request.updatedAt ?? row.request.createdAt) < cutoff) return false;
      if (!needle) return true;
      return `${row.request.reference} ${row.request.publicId} ${row.request.title} ${
        row.request.clientFirstName ?? ''
      } ${row.request.clientLastName ?? ''} ${row.request.categoryName ?? ''}`
        .toLowerCase()
        .includes(needle);
    });
  }, [rows, appliedSearch, cutoff]);

  const counts = useMemo(() => {
    const result: Record<DossierCategory, number> = {
      received: 0,
      examining: 0,
      awaiting: 0,
      validated: 0,
      refused: 0,
    };
    for (const row of searched) result[categoryOf(row)] += 1;
    return result;
  }, [searched]);

  const paymentsToCheck = payments.filter((payment) => payment.status === 'pending').length;
  const paymentsValidated = payments.filter((payment) => ['confirmed', 'reconciled'].includes(payment.status)).length;
  const paymentsRejected = payments.filter((payment) => ['rejected', 'failed'].includes(payment.status)).length;

  const matchesFilter = useCallback(
    (row: DossierRow, filter: DossierFilter) => {
      if (filter === 'payment_pending') return Number(row.request.pendingPaymentCount ?? 0) > 0;
      if (filter === 'payment_confirmed') return Number(row.request.confirmedPaymentCount ?? 0) > 0;
      if (filter === 'payment_rejected') return Number(row.request.rejectedPaymentCount ?? 0) > 0;
      return categoryOf(row) === filter;
    },
    [],
  );

  const visible = useMemo(
    () => (category === 'all' ? searched : searched.filter((row) => matchesFilter(row, category))),
    [searched, category, matchesFilter],
  );

  const badges: FinanceBadgeItem[] = [
    { key: 'awaiting', label: 'Dossier à examiner (chez les opérateurs)', value: counts.awaiting, tone: 'neutral' },
    { key: 'received', label: 'Dossier reçu', value: counts.received, tone: 'warning' },
    { key: 'examining', label: 'Dossier en cours d’examen', value: counts.examining, tone: 'info' },
    { key: 'payment_pending', label: 'Paiement à vérifier', value: paymentsToCheck, tone: 'warning' },
    { key: 'payment_confirmed', label: 'Paiement validé', value: paymentsValidated, tone: 'success' },
    { key: 'payment_rejected', label: 'Paiement rejeté', value: paymentsRejected, tone: 'danger' },
  ];

  const missionIds = useMemo(
    () => new Set((detail?.missions ?? []).map((mission) => mission.publicId)),
    [detail],
  );
  const linkedPayments = useMemo(
    () => payments.filter((payment) => payment.missionPublicId && missionIds.has(payment.missionPublicId)),
    [payments, missionIds],
  );

  const canDecide =
    selected?.workflow?.nextStage === 'finance_review' && !selected.workflow.rejected;

  // Décision rapide depuis la ligne du tableau (sans ouvrir le dossier).
  const rowCanDecide = (row: DossierRow) =>
    row.workflow?.nextStage === 'finance_review' && !row.workflow?.rejected;

  const validateRow = async (row: DossierRow) => {
    setBusy(`${row.request.publicId}-validate`);
    setError('');
    setNotice('');
    try {
      await requestsApi.submitWorkflow(row.request.publicId, {
        stage: 'finance_review',
        action: 'validate',
      });
      setNotice('Dossier validé au plan financier.');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Validation refusée.');
    } finally {
      setBusy('');
    }
  };

  const openRejectModal = (row: DossierRow) => {
    setSelected(row);
    setNote('');
    setRejectOpen(true);
  };

  const openReturnModal = (row: DossierRow) => {
    setSelected(row);
    setNote('');
    setReturnOpen(true);
  };

  const submitWorkflow = async (action: 'validate' | 'reject' | 'return', message: string) => {
    if (!selected) return;
    if ((action === 'reject' || action === 'return') && !note.trim()) {
      setError('Un motif est obligatoire pour rejeter ou retourner le dossier.');
      return;
    }
    setBusy(action);
    setError('');
    setNotice('');
    try {
      await requestsApi.submitWorkflow(selected.request.publicId, {
        stage: 'finance_review',
        action,
        note: note.trim() || undefined,
      });
      setNotice(message);
      closeDossier();
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Décision refusée.');
    } finally {
      setBusy('');
    }
  };

  const decidePayment = async (payment: PaymentItem, action: 'approve' | 'reject') => {
    if (action === 'reject' && !note.trim()) {
      setError('Indiquez le motif du rejet du paiement dans le champ prévu.');
      return;
    }
    setBusy(payment.publicId + action);
    setError('');
    setNotice('');
    try {
      await paymentsApi.validate(payment.publicId, action, action === 'reject' ? note.trim() : undefined);
      setNotice(action === 'approve' ? 'Paiement approuvé.' : 'Paiement rejeté.');
      if (selected) {
        setDetail(await requestsApi.get(selected.request.publicId));
        const refreshed = await paymentsApi.list({ scope: 'all', page: 1, pageSize: 100 }).catch(() => null);
        setPayments(asList(refreshed));
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Action refusée.');
    } finally {
      setBusy('');
    }
  };

  const downloadDossier = (row: DossierRow) => {
    const transmissionStep = row.workflow?.steps
      .filter((step) => step.stage === 'ops_review' && (step.action === 'validate' || step.action === 'transmit'))
      .slice(-1)[0];
    const lines = [
      `Dossier : ${row.request.reference}`,
      `Client : ${`${row.request.clientFirstName ?? ''} ${row.request.clientLastName ?? ''}`.trim() || 'Client'}`,
      `Prestataire : ${text(row.request.providerName, 'Non affecté')}`,
      `Description : ${text(row.request.description)}`,
      `Montant convenu : ${money(row.request.missionAmount ?? row.request.budgetFcfa)}`,
      `Transmis par : ${text(transmissionStep?.actorName)}`,
      `Statut : ${statusLabel(row.workflow?.rejected ? 'rejected' : row.workflow?.nextStage ?? '')}`,
      `Créé le : ${formatDate(row.request.createdAt)}`,
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${row.request.reference}.txt`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
  };

  const downloadAttachment = async (filePublicId: string, name: string) => {
    if (!selected) return;
    try {
      await requestsApi.downloadAttachment(selected.request.publicId, filePublicId, name);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Téléchargement impossible.');
    }
  };

  const openOrderDecision = async (mission: MissionDetail) => {
    setOrderDecision({ mission, action: 'approve' });
    // Aucune signature préremplie : le responsable saisit et trace lui-même sa signature.
    setOrderSigner('');
    setOrderSignature(null);
    setOrderReason('');
    setError('');
    setOrderLoading(true);
    try {
      const url = await apiBlobUrl(`/missions/${mission.publicId}/order.pdf`, 'application/pdf');
      if (orderPdfUrl) URL.revokeObjectURL(orderPdfUrl);
      setOrderPdfUrl(url);
    } catch {
      setOrderPdfUrl('');
    } finally {
      setOrderLoading(false);
    }
  };

  const closeOrderDecision = () => {
    setOrderDecision(null);
    setOrderSigner('');
    setOrderSignature(null);
    setOrderReason('');
    setError('');
  };

  const submitOrderDecision = async () => {
    if (!orderDecision) return;
    if (orderDecision.action === 'reject' && orderReason.trim().length < 5) {
      setError('Un motif de 5 caractères minimum est obligatoire pour rejeter.');
      return;
    }
    if (orderDecision.action === 'approve' && orderSigner.trim().length < 3) {
      setError('Saisissez votre prénom et votre nom pour signer la validation financière.');
      return;
    }
    setBusy(orderDecision.action);
    setError('');
    setNotice('');
    try {
      await missionsApi.validateOrderFinance(
        orderDecision.mission.publicId,
        orderDecision.action,
        orderDecision.action === 'reject' ? orderReason.trim() : undefined,
        orderSigner.trim() || undefined,
        orderSignature ?? undefined,
      );
      setNotice(
        orderDecision.action === 'approve'
          ? 'Ordre de mission validé financièrement.'
          : 'Ordre de mission rejeté financièrement.',
      );
      closeOrderDecision();
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Décision refusée.');
    } finally {
      setBusy('');
    }
  };

  return (
    <>
      <FinancePageHead
        title="Opérations à valider"
        subtitle="Dossiers transmis par le responsable des opérations : consulter, vérifier les montants et justificatifs, puis valider, rejeter ou retourner le dossier."
      />

      {error ? <div className="cp-alert cp-alert--error">{error}</div> : null}
      {notice ? <div className="cp-alert cp-alert--success">{notice}</div> : null}

      {orderRows.length > 0 ? (
        <section className="cp-card" style={{ marginBottom: 18 }}>
          <div className="cp-card__head">
            <div>
              <h2><FileSignature size={16} /> Ordres de mission à valider</h2>
              <p>{orderRows.length} ordre(s) transmis par les opérations.</p>
            </div>
          </div>
          <div className="cp-card__body">
            <div className="cp-table-wrap">
              <table className="cp-table ops-table">
                <thead>
                  <tr>
                    <th>Référence</th>
                    <th>Client</th>
                    <th>Prestataire</th>
                    <th>Montant</th>
                    <th>Signatures</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {orderRows.map((mission) => {
                    const order = latestOrder(mission);
                    return (
                      <tr key={mission.publicId}>
                        <td data-label="Référence">
                          <strong>{mission.publicId}</strong>
                          <div className="cp-hint">{mission.title}</div>
                        </td>
                        <td data-label="Client">{`${mission.clientFirstName ?? ''} ${mission.clientLastName ?? ''}`.trim() || 'Client'}</td>
                        <td data-label="Prestataire">{`${mission.providerFirstName ?? ''} ${mission.providerLastName ?? ''}`.trim() || '—'}</td>
                        <td data-label="Montant">{money(mission.amount)}</td>
                        <td data-label="Signatures">
                          <div>{order?.providerSignerName || 'Prestataire'} · {order?.providerSignedAt ? formatDateTime(order.providerSignedAt) : '—'}</div>
                          <div className="cp-hint">{order?.opsSignerName || 'Opérations'} · {order?.opsSignedAt ? formatDateTime(order.opsSignedAt) : '—'}</div>
                        </td>
                        <td data-label="Actions">
                          <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" onClick={() => void openOrderDecision(mission)}>
                            <ClipboardCheck size={14} /> Examiner et valider
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      ) : null}

      <FinanceBadges
        items={badges}
        active={category}
        onSelect={(key) => setCategory(key as DossierFilter)}
        ariaLabel="États des dossiers transmis"
      />

      <FinanceFilters
        search={search}
        onSearch={setSearch}
        onApply={() => setAppliedSearch(search)}
        onReset={() => {
          setSearch('');
          setAppliedSearch('');
          setCategory('awaiting');
          setPeriod('all');
        }}
        placeholder="Référence, client, objet du dossier…"
      >
        <label className="cp-field">
          <span>Décision</span>
          <select className="cp-select" value={category} onChange={(event) => setCategory(event.target.value as DossierFilter | 'all')}>
            <option value="all">Tous les dossiers</option>
            <option value="received">Dossiers reçus</option>
            <option value="examining">En cours d’examen</option>
            <option value="awaiting">En attente des opérations</option>
            <option value="validated">Validés</option>
            <option value="refused">Rejetés / retournés</option>
            <option value="payment_pending">Paiements à vérifier</option>
            <option value="payment_confirmed">Paiements validés</option>
            <option value="payment_rejected">Paiements rejetés</option>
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

      {loading ? <AgentSpinner label="Chargement des dossiers transmis…" /> : null}
      {!loading && searched.length === 0 ? (
        <AgentEmpty
          title="Aucun dossier accessible"
          hint="Les dossiers apparaissent après leur transmission par le responsable des opérations."
        />
      ) : null}
      {!loading && searched.length > 0 && visible.length === 0 ? <AgentNoResult /> : null}

      {!loading && visible.length > 0 ? (
        <div className="cp-table-wrap" style={{ overflowX: 'hidden' }}>
          <table className="cp-table ops-table">
            <thead>
              <tr>
                <th>Référence</th>
                <th>Client</th>
                <th>Prestataire</th>
                <th>Description</th>
                <th>Montant convenu</th>
                <th>Transmis par</th>
                <th>Statut</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => {
                const state = categoryOf(row);
                const transmissionStep =
                  row.workflow?.steps
                    .filter((step) => step.stage === 'ops_review' && (step.action === 'validate' || step.action === 'transmit'))
                    .slice(-1)[0] ??
                  row.workflow?.steps.filter((step) => step.stage === 'ops_review').slice(-1)[0];
                return (
                  <tr key={row.request.publicId}>
                    <td className="is-strong" data-label="Référence">{row.request.reference}</td>
                    <td data-label="Client">{`${row.request.clientFirstName ?? ''} ${row.request.clientLastName ?? ''}`.trim() || 'Client'}</td>
                    <td data-label="Prestataire">{text(row.request.providerName, 'Non affecté')}</td>
                    <td className="fin-cell-clip" data-label="Description">{text(row.request.description)}</td>
                    <td data-label="Montant convenu">{money(row.request.missionAmount ?? row.request.budgetFcfa)}</td>
                    <td className="is-muted" data-label="Transmis par">{text(transmissionStep?.actorName)}</td>
                    <td data-label="Statut">
                      <StatusPill
                        status={
                          state === 'validated'
                            ? 'approved'
                            : state === 'refused'
                              ? 'rejected'
                              : state === 'received' || state === 'examining'
                                ? 'pending_validation'
                                : 'pending'
                        }
                        label={
                          state === 'validated'
                            ? 'Validé'
                            : state === 'refused'
                              ? 'Rejeté / retourné'
                              : state === 'examining'
                                ? 'En cours d’examen'
                                : state === 'received'
                                  ? 'Reçu du responsable des opérations'
                                  : 'Chez les opérations'
                        }
                      />
                    </td>
                    <td data-label="Actions">
                      <div className="row-actions" style={{ gap: 8, flexDirection: 'column', alignItems: 'stretch' }}>
                        <button
                          type="button"
                          className="cp-icon-btn"
                          onClick={() => void openDossier(row)}
                          title="Consulter le dossier"
                          aria-label="Consulter le dossier"
                          style={{ color: '#2563eb', alignSelf: 'flex-start', marginBottom: 4 }}
                        >
                          <Eye size={15} />
                        </button>
                        <button
                          type="button"
                          className="cp-icon-btn"
                          onClick={() => downloadDossier(row)}
                          title="Télécharger le dossier"
                          aria-label="Télécharger le dossier"
                          style={{ color: '#dc2626', alignSelf: 'flex-start', marginBottom: 4 }}
                        >
                          <Download size={15} />
                        </button>
                        {(state === 'received' || state === 'examining') && can('payment.validate') ? (
                          <>
                            <button
                              type="button"
                              className="cp-btn cp-btn--primary cp-btn--sm"
                              disabled={busy === `${row.request.publicId}-examine`}
                              onClick={() => void startExamining(row)}
                              title="Ouvrir l’espace d’examen financier"
                              style={{ justifyContent: 'center' }}
                            >
                              <ClipboardCheck size={14} /> Examiner
                            </button>
                            {rowCanDecide(row) ? (
                              <button
                                type="button"
                                className="cp-btn cp-btn--primary cp-btn--sm"
                                disabled={busy === `${row.request.publicId}-validate`}
                                onClick={() => void validateRow(row)}
                                title="Valider le dossier au plan financier"
                                style={{ justifyContent: 'center' }}
                              >
                                <CheckCircle2 size={14} /> Valider
                              </button>
                            ) : null}
                            {rowCanDecide(row) ? (
                              <button
                                type="button"
                                className="cp-btn cp-btn--secondary cp-btn--sm"
                                onClick={() => openReturnModal(row)}
                                title="Retourner le dossier à l'agent du centre d'appels"
                                style={{ justifyContent: 'center' }}
                              >
                                <RotateCcw size={14} /> Retourner
                              </button>
                            ) : null}
                            {rowCanDecide(row) ? (
                              <button
                                type="button"
                                className="cp-btn cp-btn--danger cp-btn--sm"
                                onClick={() => openRejectModal(row)}
                                title="Rejeter le dossier"
                                style={{ justifyContent: 'center' }}
                              >
                                <XCircle size={14} /> Rejeter
                              </button>
                            ) : null}
                          </>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}

      {selected ? (
        <div className="cp-modal-backdrop" role="presentation" onClick={closeDossier}>
          <div
            className="cp-modal cp-modal--lg"
            role="dialog"
            aria-modal="true"
            aria-label="Examen du dossier"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="cp-modal__head">
              <div>
                <h2>Dossier {selected.request.reference}</h2>
                <small>
                  {requestStatusLabel('request', selected.request.status)}
                  {selected.workflow?.nextStageLabel ? ` · Étape courante : ${selected.workflow.nextStageLabel}` : ''}
                </small>
              </div>
              <button type="button" className="cp-modal__close" onClick={closeDossier} aria-label="Fermer">
                ×
              </button>
            </div>
            <div className="cp-modal__body">
              {detailLoading ? <AgentSpinner label="Ouverture du dossier…" /> : null}
              {!detailLoading && !detail ? <div className="cp-alert cp-alert--error">Dossier introuvable.</div> : null}
              {detail ? (
                <>
                  <div className="ops-client-card">
                    <div className="ops-client-card__identity">
                      <strong>{detail.title}</strong>
                      <StatusPill status={detail.status} label={requestStatusLabel('request', detail.status)} />
                    </div>
                    <div className="ops-client-card__item"><span>Client</span><strong>{`${detail.clientFirstName ?? ''} ${detail.clientLastName ?? ''}`.trim() || 'Client'}</strong></div>
                    <div className="ops-client-card__item"><span>Secteur</span><strong>{text(detail.categoryName)}</strong></div>
                    <div className="ops-client-card__item"><span>Lieu</span><strong>{text(detail.location)}</strong></div>
                    <div className="ops-client-card__item"><span>Budget indicatif</span><strong>{money(detail.budgetFcfa)}</strong></div>
                    <div className="ops-client-card__item"><span>Créé le</span><strong>{formatDate(detail.createdAt)}</strong></div>
                  </div>

                  <section className="cp-card">
                    <div className="cp-card__head">
                      <div><h3>Informations financières vérifiables</h3><p>Montants du dossier et missions rattachées.</p></div>
                    </div>
                    <div className="cp-card__body">
                      {detail.missions && detail.missions.length > 0 ? (
                        <div className="cp-table-wrap">
                          <table className="cp-table">
                            <thead><tr><th>Mission</th><th>Statut</th><th>Montant</th></tr></thead>
                            <tbody>
                              {detail.missions.map((mission) => (
                                <tr key={mission.publicId}>
                                  <td className="is-strong">{mission.publicId}</td>
                                  <td><StatusPill status={mission.status} label={statusLabel(mission.status)} /></td>
                                  <td>{money(mission.amount)}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ) : (
                        <p className="cp-hint">Aucune mission rattachée à ce dossier pour le moment.</p>
                      )}
                      <p className="cp-hint">{detail.description}</p>
                      {detail.constraintsText ? <p className="cp-hint">Contraintes : {detail.constraintsText}</p> : null}
                    </div>
                  </section>

                  <section className="cp-card">
                    <div className="cp-card__head">
                      <div><h3>Paiements liés au dossier</h3><p>La validation d’un paiement est distincte de la décision sur le dossier.</p></div>
                    </div>
                    <div className="cp-card__body">
                      {linkedPayments.length === 0 ? (
                        <p className="cp-hint">Aucun paiement enregistré pour ces missions.</p>
                      ) : (
                        <div className="cp-table-wrap">
                          <table className="cp-table">
                            <thead><tr><th>Référence</th><th>Montant</th><th>Moyen</th><th>Statut</th><th>Actions</th></tr></thead>
                            <tbody>
                              {linkedPayments.map((payment) => (
                                <tr key={payment.publicId}>
                                  <td className="is-strong">{payment.publicId}</td>
                                  <td>{money(payment.amount)}</td>
                                  <td className="is-muted">{payment.method}</td>
                                  <td><StatusPill status={payment.status} label={statusLabel(payment.status)} /></td>
                                  <td>
                                    {payment.status === 'pending' && can('payment.validate') ? (
                                      <div className="row-actions">
                                        <button
                                          type="button"
                                          className="cp-btn cp-btn--primary cp-btn--sm"
                                          disabled={busy === payment.publicId + 'approve'}
                                          onClick={() => void decidePayment(payment, 'approve')}
                                        >
                                          Approuver
                                        </button>
                                        <button
                                          type="button"
                                          className="cp-btn cp-btn--danger cp-btn--sm"
                                          disabled={busy === payment.publicId + 'reject'}
                                          onClick={() => void decidePayment(payment, 'reject')}
                                        >
                                          Rejeter
                                        </button>
                                      </div>
                                    ) : (
                                      <span className="cp-hint">—</span>
                                    )}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  </section>

                  <section className="cp-card">
                    <div className="cp-card__head">
                      <div><h3>Pièces et justificatifs</h3><p>Documents transmis avec le dossier.</p></div>
                    </div>
                    <div className="cp-card__body">
                      {detail.attachments && detail.attachments.length > 0 ? (
                        <div className="ops-recent__list">
                          {detail.attachments.map((attachment) => (
                            <div key={attachment.publicId} className="ops-recent__row">
                              <span className="ops-recent__icon"><FileText size={15} /></span>
                              <span className="ops-recent__body">
                                <strong>{attachment.originalName}</strong>
                                <small>{formatDateTime(attachment.createdAt)}</small>
                              </span>
                              <button
                                type="button"
                                className="cp-btn cp-btn--secondary cp-btn--sm"
                                onClick={() => void downloadAttachment(attachment.publicId, attachment.originalName)}
                              >
                                <Download size={14} /> Consulter
                              </button>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="cp-hint">Aucune pièce jointe.</p>
                      )}
                    </div>
                  </section>

                  <section className="cp-card">
                    <div className="cp-card__head">
                      <div><h3>Circuit de validation</h3><p>Agent → responsable des opérations → responsable financier.</p></div>
                    </div>
                    <div className="cp-card__body">
                      {selected.workflow?.steps.length ? (
                        <ul className="kv-list">
                          {selected.workflow.steps.map((step, index) => (
                            <li key={`${step.stage}-${index}`}>
                              <span>
                                {STAGE_ORDER.indexOf(step.stage) + 1}. {step.stageLabel} · {ACTION_LABELS[step.action] ?? step.action}
                                {step.note ? ` — ${step.note}` : ''}
                              </span>
                              <strong>{step.actorName ?? step.actorPublicId} · {formatDateTime(step.createdAt)}</strong>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="cp-hint">Aucune étape enregistrée.</p>
                      )}
                    </div>
                  </section>

                  <section className="cp-card">
                    <div className="cp-card__head">
                      <div><h3>Intervenants</h3><p>Agent du centre d’appel et responsable des opérations, avec date et heure d’intervention.</p></div>
                    </div>
                    <div className="cp-card__body">
                      <ul className="kv-list">
                        {(() => {
                          const agentStep = selected.workflow?.steps.find((step) => step.stage === 'agent_review');
                          const opsStep = selected.workflow?.steps.find((step) => step.stage === 'ops_review');
                          const financeStep = selected.workflow?.steps
                            .filter((step) => step.stage === 'finance_review')
                            .slice(-1)[0];
                          return (
                            <>
                              <li>
                                <span>1. Agent du centre d’appel</span>
                                <strong>{agentStep ? `${agentStep.actorName ?? agentStep.actorPublicId} · ${formatDateTime(agentStep.createdAt)}` : '—'}</strong>
                              </li>
                              <li>
                                <span>2. Responsable des opérations</span>
                                <strong>{opsStep ? `${opsStep.actorName ?? opsStep.actorPublicId} · ${formatDateTime(opsStep.createdAt)}` : '—'}</strong>
                              </li>
                              <li>
                                <span>3. Responsable financier</span>
                                <strong>{financeStep ? `${financeStep.actorName ?? financeStep.actorPublicId} · ${formatDateTime(financeStep.createdAt)}` : '—'}</strong>
                              </li>
                            </>
                          );
                        })()}
                      </ul>
                    </div>
                  </section>

                  {canDecide ? (
                    <section className="cp-card">
                      <div className="cp-card__head">
                        <div>
                          <h3>Décision du responsable financier</h3>
                          <p>Motif obligatoire en cas de rejet ou de retour à l’agent du centre d’appels.</p>
                        </div>
                      </div>
                      <div className="cp-card__body">
                        <label className="cp-field">
                          <span>Motif / observations</span>
                          <textarea
                            className="cp-input"
                            rows={3}
                            value={note}
                            onChange={(event) => setNote(event.target.value)}
                            placeholder="Précisez l’anomalie, le montant contesté ou la pièce manquante."
                          />
                        </label>
                        <div className="row-actions" style={{ marginTop: 12 }}>
                          <button
                            type="button"
                            className="cp-btn cp-btn--primary cp-btn--sm"
                            disabled={busy === 'validate'}
                            onClick={() => void submitWorkflow('validate', 'Dossier validé au plan financier.')}
                          >
                            <CheckCircle2 size={14} /> Valider le dossier
                          </button>
                          <button
                            type="button"
                            className="cp-btn cp-btn--secondary cp-btn--sm"
                            onClick={() => setReturnOpen(true)}
                          >
                            <RotateCcw size={14} /> Retourner à l’agent
                          </button>
                          <button
                            type="button"
                            className="cp-btn cp-btn--danger cp-btn--sm"
                            onClick={() => setRejectOpen(true)}
                          >
                            <XCircle size={14} /> Rejeter le dossier
                          </button>
                        </div>
                      </div>
                    </section>
                  ) : (
                    <div className="cp-alert cp-alert--info">
                      {selected.workflow?.rejected
                        ? 'Ce dossier a été rejeté : aucune nouvelle décision financière n’est possible.'
                        : selected.workflow?.nextStage === 'ops_review' || selected.workflow?.nextStage === 'agent_review'
                          ? 'Ce dossier n’a pas encore été transmis par le responsable des opérations : aucune décision financière n’est possible.'
                          : 'Ce dossier est déjà validé au plan financier.'}
                    </div>
                  )}
                </>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {rejectOpen && selected ? (
        <div className="cp-modal-backdrop" role="presentation" onClick={() => setRejectOpen(false)}>
          <div className="cp-modal" role="dialog" aria-modal="true" aria-label="Rejeter le dossier" onClick={(event) => event.stopPropagation()}>
            <div className="cp-modal__head">
              <div><h2>Rejeter le dossier</h2><small>{selected.request.reference}</small></div>
              <button type="button" className="cp-modal__close" onClick={() => setRejectOpen(false)} aria-label="Fermer">×</button>
            </div>
            <div className="cp-modal__body">
              <label className="cp-field">
                <span>Motif du rejet (obligatoire)</span>
                <textarea className="cp-input" rows={3} value={note} onChange={(event) => setNote(event.target.value)} placeholder="Précisez le motif du rejet." />
              </label>
              <div className="row-actions" style={{ marginTop: 12 }}>
                <button type="button" className="cp-btn cp-btn--danger cp-btn--sm" disabled={busy === 'reject' || !note.trim()} onClick={() => { setRejectOpen(false); void submitWorkflow('reject', 'Dossier rejeté.'); }}>
                  Enregistrer le rejet
                </button>
                <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => setRejectOpen(false)}>Annuler</button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {returnOpen && selected ? (
        <div className="cp-modal-backdrop" role="presentation" onClick={() => setReturnOpen(false)}>
          <div className="cp-modal" role="dialog" aria-modal="true" aria-label="Retourner aux opérations" onClick={(event) => event.stopPropagation()}>
            <div className="cp-modal__head">
              <div><h2>Retourner aux opérations</h2><small>{selected.request.reference}</small></div>
              <button type="button" className="cp-modal__close" onClick={() => setReturnOpen(false)} aria-label="Fermer">×</button>
            </div>
            <div className="cp-modal__body">
              <label className="cp-field">
                <span>Motif (obligatoire)</span>
                <textarea className="cp-input" rows={3} value={note} onChange={(event) => setNote(event.target.value)} placeholder="Précisez le motif du retour." />
              </label>
              <div className="row-actions" style={{ marginTop: 12 }}>
                <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" disabled={busy === 'return' || !note.trim()} onClick={() => { setReturnOpen(false); void submitWorkflow('return', 'Dossier retourné au responsable des opérations.'); }}>
                  Enregistrer et envoyer
                </button>
                <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => setReturnOpen(false)}>Annuler</button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      <p className="cp-hint" style={{ marginTop: 12 }}>
        Un dossier ne devient examinable qu’après sa transmission par le responsable des opérations.
        La validation financière du dossier, la validation d’un paiement et l’exécution d’un reversement
        restent trois étapes distinctes.
      </p>

      {orderDecision ? (
        <div className="cp-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closeOrderDecision(); }}>
          <section className="cp-modal cp-modal--lg" role="dialog" aria-modal="true" aria-label="Validation de l'ordre de mission">
            <header className="cp-modal__head">
              <div>
                <h2>Validation financière de l’ordre</h2>
                <small>{orderDecision.mission.publicId} · {`${orderDecision.mission.clientFirstName ?? ''} ${orderDecision.mission.clientLastName ?? ''}`.trim()} · {`${orderDecision.mission.providerFirstName ?? ''} ${orderDecision.mission.providerLastName ?? ''}`.trim()}</small>
              </div>
              <button type="button" className="cp-modal__close" onClick={closeOrderDecision} aria-label="Fermer">✕</button>
            </header>
            <div className="cp-modal__body">
              <div className="ops-meta">
                <div><span>Montant</span><strong>{money(orderDecision.mission.amount)}</strong></div>
                <div><span>Acompte</span><strong>{money(orderDecision.mission.depositAmount)}</strong></div>
                <div><span>Début</span><strong>{formatDate(orderDecision.mission.startDate)}</strong></div>
                <div><span>Fin</span><strong>{formatDate(orderDecision.mission.endDate)}</strong></div>
              </div>
              {orderLoading ? <AgentSpinner label="Chargement du PDF…" /> : null}
              {orderPdfUrl ? (
                <iframe title="Ordre de mission PDF" src={orderPdfUrl} className="ops-pdf-frame" style={{ width: '100%', height: '52vh', border: '1px solid var(--cl-line)', borderRadius: 8, marginTop: 12 }} />
              ) : null}
              <label className="cp-field" style={{ marginTop: 12 }}>
                <span>Signature du responsable financier — prénom et nom {orderDecision.action === 'approve' ? '(obligatoire)' : ''}</span>
                <input className="cp-input" value={orderSigner} onChange={(event) => setOrderSigner(event.target.value)} placeholder="Prénom Nom" autoComplete="off" />
              </label>
              <div className="cp-field">
                <span>Tracé de la signature {orderDecision.action === 'approve' ? '(recommandé)' : '(facultatif)'}</span>
                <SignaturePad onChange={setOrderSignature} disabled={busy === 'approve' || busy === 'reject'} />
              </div>
              {orderDecision.action === 'reject' ? (
                <label className="cp-field">
                  <span>Motif du rejet (obligatoire)</span>
                  <textarea className="cp-textarea" rows={3} value={orderReason} onChange={(event) => setOrderReason(event.target.value)} />
                </label>
              ) : null}
            </div>
            <footer className="cp-modal__foot">
              <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={closeOrderDecision}>Fermer</button>
              {orderDecision.action === 'approve' ? (
                <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" onClick={() => setOrderDecision({ mission: orderDecision.mission, action: 'reject' })}>Rejeter</button>
              ) : (
                <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => setOrderDecision({ mission: orderDecision.mission, action: 'approve' })}>Retour</button>
              )}
              <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" disabled={busy === 'approve' || busy === 'reject'} onClick={() => void submitOrderDecision()}>
                {orderDecision.action === 'approve' ? 'Valider financièrement' : 'Confirmer le rejet'}
              </button>
            </footer>
          </section>
        </div>
      ) : null}
    </>
  );
}
