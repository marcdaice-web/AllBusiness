// Historique des opérations — agent du centre d'appels.
// Filtres Jour (1 à 31), Mois et Type (Validation, Suivi, Envoi, Autre).
// La suppression d'une ligne est définitive (base de données comprise) : une
// opération supprimée ne réapparaît jamais dans l'historique. Le PDF reprend
// exactement les filtres affichés.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarDays, Download, History, RotateCcw, Trash2 } from 'lucide-react';
import { ApiError } from '../../api/client';
import { operationsApi, type OperationItem, type OperationMode } from '../../api/endpoints';
import { useAuth } from '../../auth/AuthContext';
import { AgentEmpty, AgentPageHead, AgentSpinner } from './agent-ui';
import './agent-centre-appel.css';

const today = () => new Date().toISOString().slice(0, 10);
const currentMonth = () => new Date().toISOString().slice(0, 7);

type OperationType = 'validation' | 'suivi' | 'envoi' | 'autre';

const TYPE_OPTIONS: { value: '' | OperationType; label: string }[] = [
  { value: '', label: 'Tous les types' },
  { value: 'validation', label: 'Validation' },
  { value: 'suivi', label: 'Suivi' },
  { value: 'envoi', label: 'Envoi' },
  { value: 'autre', label: 'Autre' },
];

const ACTION_LABELS: Record<string, string> = {
  'request.created': 'Demande créée',
  'request.assigned': 'Demande affectée',
  'request.status': 'Statut de la demande modifié',
  'request.updated': 'Dossier complété',
  'request.workflow.transmit': 'Dossier transmis',
  'request.workflow.validate': 'Dossier validé',
  'request.workflow.reject': 'Dossier rejeté',
  'assistant.accept': 'Assistant — proposition acceptée',
  'assistant.reject': 'Assistant — proposition rejetée',
  'assistant.modify': 'Assistant — proposition modifiée',
  'assistant.redo': 'Assistant — analyse relancée',
  'assistant.cancel': 'Assistant — proposition annulée',
  'mission.created': 'Ordre de mission créé',
  'mission.order_sent': 'Ordre de mission signé et envoyé',
  'kyc.decision': 'Décision KYC enregistrée',
  'kyc.observation': 'Observation KYC enregistrée',
  'kyc.document_accessed': 'Justificatif consulté',
  'payment.confirmed': 'Paiement confirmé',
  'payout.paid': 'Règlement effectué',
  'user.document_uploaded': 'Justificatif déposé',
  'user.document_removed': 'Justificatif retiré',
};

function typeOf(action: string): OperationType {
  if (/(validate|approv|accept|confirm|decision|paid|resolved)/.test(action)) return 'validation';
  if (/(status|assign|update|observ|comment|follow|created|uploaded|removed)/.test(action)) return 'suivi';
  if (/(send|transmit|mail|notify|outbox|export|order_sent)/.test(action)) return 'envoi';
  return 'autre';
}

function summarize(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) return value.map(summarize).filter(Boolean).join(' · ');
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>;
    if (record.reason) return summarize(record.reason);
    if (record.context) return summarize(record.context);
    return Object.values(record)
      .filter((v) => typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean')
      .map(String)
      .filter((v) => !/^[A-Za-z0-9_-]{20,}$/.test(v))
      .join(' · ');
  }
  return '';
}

function detailOf(item: OperationItem): string {
  const raw = item.details as unknown;
  if (raw === null || raw === undefined || raw === '') return '';
  if (typeof raw === 'object') return summarize(raw);
  try {
    return summarize(JSON.parse(String(raw)));
  } catch {
    return String(raw);
  }
}

const dateOnly = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('fr-FR');
};

const timeOnly = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
};

export function HistoriqueAgentPage() {
  const { user } = useAuth();
  const currentYear = new Date().getFullYear();
  const [dayFilter, setDayFilter] = useState('');
  const [monthFilter, setMonthFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState<'' | OperationType>('');
  const [mode, setMode] = useState<OperationMode>('all');
  const [date, setDate] = useState(today());
  const [month, setMonth] = useState(currentMonth());
  const [items, setItems] = useState<OperationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [downloading, setDownloading] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [clearing, setClearing] = useState(false);

  useEffect(() => {
    if (dayFilter && monthFilter) {
      setMode('day');
      setDate(`${currentYear}-${monthFilter}-${dayFilter}`);
    } else if (monthFilter) {
      setMode('month');
      setMonth(`${currentYear}-${monthFilter}`);
    } else if (dayFilter) {
      setMode('day');
      const m = new Date().toISOString().slice(5, 7);
      setDate(`${currentYear}-${m}-${dayFilter}`);
    } else {
      setMode('all');
    }
  }, [dayFilter, monthFilter, currentYear]);

  const query = useMemo(
    () => ({
      mode,
      ...(mode === 'day' ? { date } : {}),
      ...(mode === 'month' ? { month } : {}),
      ...(typeFilter ? { type: typeFilter } : {}),
    }),
    [mode, date, month, typeFilter],
  );

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await operationsApi.list({ ...query, trash: '0' });
      setItems(Array.isArray(res.items) ? res.items : []);
      setError('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Historique indisponible.');
    } finally {
      setLoading(false);
    }
  }, [query]);

  useEffect(() => { void load(); }, [load]);

  // Confirmation temporaire : le message disparaît automatiquement.
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 2000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const filtered = useMemo(
    () => (typeFilter ? items.filter((item) => typeOf(item.action) === typeFilter) : items),
    [items, typeFilter],
  );

  const download = async () => {
    setDownloading(true);
    setError('');
    try {
      await operationsApi.downloadPdf(query);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Téléchargement du PDF impossible.');
    } finally {
      setDownloading(false);
    }
  };

  const clearAll = async () => {
    if (!window.confirm('Vider tout l\'historique affiché ? Les opérations seront déplacées dans la corbeille.')) return;
    setClearing(true);
    setError('');
    try {
      await operationsApi.clear();
      setNotice('Historique vidé. Les opérations ont été déplacées dans la corbeille.');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Vidage impossible.');
    } finally {
      setClearing(false);
    }
  };

  const removeOne = async (item: OperationItem) => {
    setBusyId(item.id);
    setError('');
    try {
      // Suppression définitive : la ligne est retirée côté serveur et ne peut
      // plus réapparaître, ni après actualisation, ni à la reconnexion.
      await operationsApi.remove(item.id);
      setItems((prev) => prev.filter((row) => row.id !== item.id));
      setNotice('Opération supprimée définitivement.');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Suppression impossible.');
    } finally {
      setBusyId(null);
    }
  };

  const reset = () => {
    setDayFilter(''); setMonthFilter(''); setTypeFilter('');
    setMode('all');
  };

  return (
    <>
      <AgentPageHead
        title="Historique des opérations"
        subtitle={`Journal personnel de ${user?.firstName ?? ''} ${user?.lastName ?? ''} — consultation et export sans données techniques.`}
        actions={
          <>
            <button
              type="button"
              className="cp-btn cp-btn--secondary cp-btn--sm"
              onClick={() => void clearAll()}
              disabled={clearing || filtered.length === 0}
              title="Vider l'historique"
            >
              <Trash2 size={15} /> {clearing ? 'Vidage…' : 'Vider'}
            </button>
            <button
              type="button"
              className="cp-btn cp-btn--secondary cp-btn--sm"
              onClick={() => void download()}
              disabled={downloading || filtered.length === 0}
            >
              <Download size={15} /> {downloading ? 'Génération…' : 'Exporter en PDF'}
            </button>
          </>
        }
      />

      {error ? <div className="cp-alert cp-alert--error">{error}</div> : null}
      {notice ? <div className="cp-alert cp-alert--success">{notice}</div> : null}

      <div className="cp-toolbar">
          <label className="cp-field">
            <span>Jour</span>
            <select className="cp-select" value={dayFilter} onChange={(e) => setDayFilter(e.target.value)}>
              <option value="">Tous les jours</option>
              {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                <option key={d} value={String(d).padStart(2, '0')}>{d}</option>
              ))}
            </select>
          </label>
          <label className="cp-field">
            <span>Mois</span>
            <select className="cp-select" value={monthFilter} onChange={(e) => setMonthFilter(e.target.value)}>
              <option value="">Tous les mois</option>
              {['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'].map((m, i) => (
                <option key={m} value={String(i + 1).padStart(2, '0')}>{m}</option>
              ))}
            </select>
          </label>
          <label className="cp-field">
            <span>Type</span>
            <select
              className="cp-select"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as '' | OperationType)}
            >
              {TYPE_OPTIONS.map((option) => <option key={option.value || 'all'} value={option.value}>{option.label}</option>)}
            </select>
          </label>
          <div className="cp-toolbar__actions">
            <span className="cp-hint" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 41 }}>
              <History size={14} /> {filtered.length} opération(s)
            </span>
            <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm cp-toolbar__reset" onClick={reset}>
              <RotateCcw size={15} /> Réinitialiser
            </button>
          </div>
      </div>

      {loading ? <AgentSpinner label="Chargement de votre historique…" /> : null}
      {!loading && filtered.length === 0 ? (
        <AgentEmpty
          title="Aucune opération"
          hint="Aucune opération ne correspond à la période et au type sélectionnés."
        />
      ) : null}

      {!loading && filtered.length > 0 ? (
        <>
        <div className="cp-table-wrap agent-history-table-wrap">
          <table className="cp-table agent-history-table">
            <thead>
              <tr>
                <th>Opérations</th>
                <th className="agent-history-table__description">Description</th>
                <th>Date</th>
                <th className="agent-history-table__actions-head">Action</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((item) => {
                const action = item.label || ACTION_LABELS[item.action] || 'Activité enregistrée';
                // La description est générée côté serveur à partir de l'action
                // réelle : elle ne peut jamais être vide.
                const description = item.description?.trim() || detailOf(item) || action;
                return (
                  <tr key={item.id}>
                    <td className="is-strong">{action}</td>
                    <td className="is-muted agent-history-table__description-cell">{description}</td>
                    <td className="is-muted">{dateOnly(item.createdAt)}</td>
                    <td className="agent-history-table__actions-cell">
                      <button
                        type="button"
                        className="cp-icon-btn agent-trash-btn"
                        disabled={busyId === item.id}
                        onClick={() => void removeOne(item)}
                        title="Supprimer définitivement"
                        aria-label="Supprimer définitivement cette opération"
                      >
                        <Trash2 size={15} />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Mobile : une carte par opération — toutes les colonnes restent lisibles,
            sans tableau comprimé ni défilement horizontal. */}
        <div className="agent-history-cards" aria-label="Historique des opérations">
          {filtered.map((item) => {
            const action = item.label || ACTION_LABELS[item.action] || 'Activité enregistrée';
            const description = item.description?.trim() || detailOf(item) || action;
            return (
              <article key={item.id} className="agent-history-card">
                <div className="agent-history-card__head">
                  <strong>{action}</strong>
                  <button
                    type="button"
                    className="cp-icon-btn agent-trash-btn"
                    disabled={busyId === item.id}
                    onClick={() => void removeOne(item)}
                    title="Supprimer définitivement"
                    aria-label="Supprimer définitivement cette opération"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
                <p className="agent-history-card__description">{description}</p>
                <div className="agent-history-card__foot">
                  <span><CalendarDays size={13} /> {dateOnly(item.createdAt)} · {timeOnly(item.createdAt)}</span>
                  {item.entityId ? <span className="agent-history-card__ref">{item.entityId}</span> : null}
                </div>
              </article>
            );
          })}
        </div>
        </>
      ) : null}


    </>
  );
}
