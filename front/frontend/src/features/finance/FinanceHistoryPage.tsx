// Historique des opérations du responsable financier — traçabilité durable :
// utilisateur, date, heure, référence et détails. Aucune suppression n'est
// proposée ici : un historique financier ne se modifie pas.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, History, Trash2 } from 'lucide-react';
import { ApiError } from '../../api/client';
import { operationsApi, type OperationItem, type OperationMode } from '../../api/endpoints';
import { formatDate, formatDateTime } from '../../common/format';
import { AgentEmpty, AgentNoResult, AgentSpinner } from '../agent-centre-appel/agent-ui';
import {
  FinanceBadges,
  FinanceFilters,
  FinancePageHead,
  text,
  type FinanceBadgeItem,
} from './finance-shared';
import '../../features/operations-manager/operations-manager.css';

type OperationType = 'validation' | 'suivi' | 'envoi' | 'autre';

const TYPE_OPTIONS: { value: '' | OperationType; label: string }[] = [
  { value: '', label: 'Tous les types' },
  { value: 'validation', label: 'Validation' },
  { value: 'suivi', label: 'Suivi' },
  { value: 'envoi', label: 'Envoi' },
  { value: 'autre', label: 'Autre' },
];

// Libellés français de l'historique. Les codes d'action restent techniques en
// base ; seule la restitution à l'écran et dans le PDF est traduite.
const ACTION_LABELS: Record<string, string> = {
  'payment.registered': 'Paiement enregistré',
  'payment.confirmed': 'Paiement confirmé',
  'payment.validated': 'Paiement validé',
  'payment.rejected': 'Paiement rejeté',
  'payment.failed': 'Paiement échoué',
  'payment.cancelled': 'Paiement annulé',
  'payment.provider_failure': 'Échec signalé par l’opérateur',
  'payment.provider_event_amount_mismatch': 'Écart de montant signalé par l’opérateur',
  'payment.webhook_rejected': 'Notification opérateur rejetée',
  'payment.self_validation_denied': 'Auto-validation refusée',
  'payout.prepared': 'Reversement préparé',
  'payout.examined': 'Reversement examiné',
  'payout.validated': 'Reversement validé',
  'payout.paid': 'Reversement exécuté',
  'payout.rejected': 'Reversement rejeté',
  'payout.failed': 'Reversement échoué',
  'refund.prepared': 'Remboursement préparé',
  'refund.processed': 'Remboursement exécuté',
  'finance.reconciled': 'Rapprochement enregistré',
  'finance.transfer_prepared': 'Transfert préparé',
  'finance.transfer_validated': 'Transfert validé',
  'finance.transfer_executed': 'Transfert exécuté',
  'request.created': 'Demande créée',
  'request.assigned': 'Demande affectée',
  'request.status_changed': 'Statut de la demande modifié',
  'request.updated': 'Demande mise à jour',
  'request.denied': 'Demande refusée',
  'request.workflow.validate': 'Dossier validé',
  'request.workflow.reject': 'Dossier rejeté',
  'request.workflow.return': 'Dossier retourné',
  'request.workflow.transmit': 'Dossier transmis',
  'mission.created': 'Mission créée',
  'mission.order_prepared': 'Ordre de mission préparé',
  'mission.order_sent': 'Ordre de mission envoyé',
  'mission.order_signed_operations': 'Ordre de mission signé et transmis',
  'mission.order_submitted_finance': 'Ordre transmis à la finance',
  'mission.order_signature_verified': 'Signature de l’ordre vérifiée',
  'mission.order_returned': 'Ordre de mission retourné',
  'mission.accepted': 'Mission acceptée',
  'mission.refused': 'Mission refusée',
  'mission.started': 'Mission démarrée',
  'mission.ended': 'Fin de mission signalée',
  'mission.completed': 'Mission terminée',
  'mission.closed': 'Mission clôturée',
  'mission.cancelled': 'Mission annulée',
  'mission.on_hold': 'Mission mise en attente',
  'mission.in_progress': 'Mission reprise',
  'mission.provider_reassigned': 'Prestataire réaffecté',
  'mission.evidence_added': 'Preuve d’exécution ajoutée',
  'mission.issue_reported': 'Incident de mission signalé',
  'mission.eligibility_denied': 'Mission refusée — éligibilité insuffisante',
  'mission.start_denied': 'Démarrage de mission refusé',
  'kyc.submitted': 'Dossier KYC déposé',
  'kyc.viewed': 'Dossier KYC consulté',
  'kyc.approved': 'Dossier KYC validé',
  'kyc.rejected': 'Dossier KYC refusé',
  'kyc.observation_added': 'Observation KYC enregistrée',
  'kyc.document_accessed': 'Justificatif KYC consulté',
  'commission.rate_created': 'Taux de commission ajouté',
  'commission.rate_deleted': 'Taux de commission supprimé',
  'sale.recorded': 'Vente enregistrée',
  'user.document_uploaded': 'Justificatif déposé',
  'user.document_removed': 'Justificatif retiré',
  'ad.submitted': 'Publicité déposée',
  'ad.published': 'Publicité publiée',
  'ad.reviewed': 'Publicité examinée',
  'ad.pricing_updated': 'Tarifs publicitaires mis à jour',
  'settings.updated': 'Paramètre modifié',
  'settings.update': 'Paramètre modifié',
  'assistant.accept': 'Assistant — proposition acceptée',
  'assistant.reject': 'Assistant — proposition rejetée',
  'assistant.modify': 'Assistant — proposition modifiée',
  'assistant.redo': 'Assistant — analyse relancée',
  'assistant.cancel': 'Assistant — proposition annulée',
};

function typeOf(action: string): OperationType {
  if (/(validate|approv|accept|confirm|decision|paid|reconcil|resolved)/.test(action)) return 'validation';
  if (/(status|assign|update|observ|comment|follow|created|uploaded|removed)/.test(action)) return 'suivi';
  if (/(send|transmit|mail|notify|outbox|export)/.test(action)) return 'envoi';
  return 'autre';
}

function detailsOf(item: OperationItem): string {
  const raw = item.details as unknown;
  if (raw === null || raw === undefined || raw === '') return '';
  if (typeof raw === 'object') {
    const record = raw as Record<string, unknown>;
    return Object.values(record)
      .filter((value) => ['string', 'number', 'boolean'].includes(typeof value))
      .map(String)
      .join(' · ');
  }
  try {
    const parsed = JSON.parse(String(raw)) as Record<string, unknown>;
    if (parsed && typeof parsed === 'object') {
      return Object.values(parsed)
        .filter((value) => ['string', 'number', 'boolean'].includes(typeof value))
        .map(String)
        .join(' · ');
    }
  } catch {
    return String(raw);
  }
  return String(raw);
}

const today = () => new Date().toISOString().slice(0, 10);
const currentMonth = () => new Date().toISOString().slice(0, 7);

export function FinanceHistoryPage() {
  const currentYear = new Date().getFullYear();
  const [mode, setMode] = useState<OperationMode>('all');
  const [date, setDate] = useState(today());
  const [month, setMonth] = useState(currentMonth());
  const [dayFilter, setDayFilter] = useState('');
  const [monthFilter, setMonthFilter] = useState('');
  const [type, setType] = useState<'' | OperationType>('');
  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [items, setItems] = useState<OperationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [downloading, setDownloading] = useState(false);
  const [removing, setRemoving] = useState<number | null>(null);

  useEffect(() => {
    if (dayFilter && monthFilter) {
      setMode('day');
      setDate(`${currentYear}-${monthFilter}-${dayFilter}`);
    } else if (monthFilter) {
      setMode('month');
      setMonth(`${currentYear}-${monthFilter}`);
    } else if (dayFilter) {
      setMode('day');
      setDate(`${currentYear}-${new Date().toISOString().slice(5, 7)}-${dayFilter}`);
    } else {
      setMode('all');
    }
  }, [dayFilter, monthFilter, currentYear]);

  const query = useMemo(
    () => ({
      mode,
      ...(mode === 'day' ? { date } : {}),
      ...(mode === 'month' ? { month } : {}),
      ...(type ? { type } : {}),
      trash: '0' as const,
    }),
    [mode, date, month, type],
  );

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await operationsApi.list(query);
      setItems(Array.isArray(res.items) ? res.items : []);
      setError('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Historique indisponible.');
    } finally {
      setLoading(false);
    }
  }, [query]);

  useEffect(() => {
    void load();
  }, [load]);

  const visible = useMemo(() => {
    const needle = appliedSearch.trim().toLowerCase();
    return items.filter((item) => {
      if (type && typeOf(item.action) !== type) return false;
      if (!needle) return true;
      return `${ACTION_LABELS[item.action] ?? item.label} ${item.actorName ?? ''} ${item.actorPublicId ?? ''} ${
        item.entityId ?? ''
      } ${detailsOf(item)}`
        .toLowerCase()
        .includes(needle);
    });
  }, [items, type, appliedSearch]);

  const counts = useMemo(() => {
    const result: Record<OperationType, number> = { validation: 0, suivi: 0, envoi: 0, autre: 0 };
    for (const item of items) result[typeOf(item.action)] += 1;
    return result;
  }, [items]);

  const badges: FinanceBadgeItem[] = [
    { key: 'total', label: 'Opérations tracées', value: items.length, tone: 'info' },
    { key: 'validation', label: 'Validations', value: counts.validation, tone: 'success' },
    { key: 'envoi', label: 'Transmissions et envois', value: counts.envoi, tone: 'warning' },
    { key: 'suivi', label: 'Suivi', value: counts.suivi, tone: 'neutral' },
  ];

  const removeEntry = async (id: number) => {
    setRemoving(id);
    setError('');
    try {
      await operationsApi.remove(id);
      setItems((prev) => prev.filter((item) => item.id !== id));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Suppression impossible.');
    } finally {
      setRemoving(null);
    }
  };

  const download = async () => {
    setDownloading(true);
    setError('');
    try {
      await operationsApi.downloadPdf({
        mode,
        ...(mode === 'day' ? { date } : {}),
        ...(mode === 'month' ? { month } : {}),
        ...(type ? { type } : {}),
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Téléchargement du PDF impossible.');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <>
      <FinancePageHead
        title="Historique des opérations"
        subtitle="Traçabilité de vos actions financières : heure, référence et détails. Les lignes sont conservées."
        actions={
          <button
            type="button"
            className="cp-btn cp-btn--secondary cp-btn--sm"
            onClick={() => void download()}
            disabled={downloading || visible.length === 0}
          >
            <Download size={15} /> {downloading ? 'Génération…' : 'Exporter en PDF'}
          </button>
        }
      />

      {error ? <div className="cp-alert cp-alert--error">{error}</div> : null}

      <FinanceBadges
        items={badges}
        active={type || undefined}
        onSelect={(key) => setType(type === key ? '' : (key === 'total' ? '' : (key as OperationType)))}
        ariaLabel="Indicateurs de l’historique"
      />

      <FinanceFilters
        search={search}
        onSearch={setSearch}
        onApply={() => setAppliedSearch(search)}
        onReset={() => {
          setSearch('');
          setAppliedSearch('');
          setDayFilter('');
          setMonthFilter('');
          setType('');
        }}
        placeholder="Action, utilisateur, référence, détails…"
      >
        <label className="cp-field">
          <span>Jour</span>
          <select className="cp-select" value={dayFilter} onChange={(event) => setDayFilter(event.target.value)}>
            <option value="">Tous les jours</option>
            {Array.from({ length: 31 }, (_, index) => index + 1).map((day) => (
              <option key={day} value={String(day).padStart(2, '0')}>{day}</option>
            ))}
          </select>
        </label>
        <label className="cp-field">
          <span>Mois</span>
          <select className="cp-select" value={monthFilter} onChange={(event) => setMonthFilter(event.target.value)}>
            <option value="">Tous les mois</option>
            {['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'].map((label, index) => (
              <option key={label} value={String(index + 1).padStart(2, '0')}>{label}</option>
            ))}
          </select>
        </label>
        <label className="cp-field">
          <span>Type</span>
          <select className="cp-select" value={type} onChange={(event) => setType(event.target.value as '' | OperationType)}>
            {TYPE_OPTIONS.map((option) => (
              <option key={option.value || 'all'} value={option.value}>{option.label}</option>
            ))}
          </select>
        </label>
      </FinanceFilters>

      {loading ? <AgentSpinner label="Chargement de votre historique…" /> : null}
      {!loading && items.length === 0 ? (
        <AgentEmpty title="Aucune opération" hint="Vos actions financières apparaîtront ici avec leur traçabilité complète." />
      ) : null}
      {!loading && items.length > 0 && visible.length === 0 ? <AgentNoResult /> : null}

      {!loading && visible.length > 0 ? (
        <div className="cp-table-wrap">
          <table className="cp-table ops-table">
            <thead>
              <tr>
                <th>Action</th>
                <th>Heure</th>
                <th>Référence</th>
                <th>Détails</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((item) => (
                <tr key={item.id}>
                  <td className="is-strong">{ACTION_LABELS[item.action] ?? item.label ?? 'Opération enregistrée'}</td>
                  <td className="is-muted">
                    {new Date(item.createdAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
                  </td>
                  <td className="is-muted">{text(item.entityId ?? item.entityType)}</td>
                  <td className="is-muted">
                    {detailsOf(item) || formatDateTime(item.createdAt)}
                  </td>
                  <td>
                    <button
                      type="button"
                      className="cp-icon-btn"
                      style={{ color: '#ef4444' }}
                      title="Supprimer l'entrée"
                      aria-label="Supprimer l'entrée"
                      disabled={removing === item.id}
                      onClick={() => void removeEntry(item.id)}
                    >
                      <Trash2 size={15} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      <p className="cp-hint" style={{ marginTop: 12 }}>
        <History size={13} style={{ verticalAlign: -2, marginRight: 4 }} />
        Seules vos propres opérations sont affichées. La suppression d'une entrée est possible via l'icône de corbeille.
      </p>
    </>
  );
}
