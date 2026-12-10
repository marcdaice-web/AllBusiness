// Historique des opérations — journal personnel des espaces internes (09/11).
// Chaque acteur ne voit que SES opérations : le serveur filtre par utilisateur.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarDays, Download, Trash2 } from 'lucide-react';
import { ApiError } from '../../api/client';
import { operationsApi, type OperationItem, type OperationMode } from '../../api/endpoints';
import { useAuth } from '../../auth/AuthContext';
import { Alert, Button, Empty, Modal, PageHeader, Spinner } from '../../components/ui';
import './operations.css';

const today = () => new Date().toISOString().slice(0, 10);
const currentMonth = () => new Date().toISOString().slice(0, 7);

function detailOf(item: OperationItem): string {
  if (!item.details) return '';
  try {
    const parsed = JSON.parse(item.details) as { reason?: string | null; context?: unknown };
    if (parsed.reason) return parsed.reason;
    if (parsed.context) {
      if (typeof parsed.context === 'string') return parsed.context;
      const values = Object.values(parsed.context as Record<string, unknown>)
        .filter((v) => typeof v === 'string' || typeof v === 'number')
        .map(String);
      return values.join(' · ');
    }
  } catch {
    return item.details;
  }
  return '';
}

const ACTION_LABELS: Record<string, string> = {
  'request.created': 'Demande créée',
  'request.assigned': 'Demande affectée',
  'request.status': 'Statut de la demande modifié',
  'request.workflow.transmit': 'Dossier transmis',
  'request.workflow.validate': 'Dossier validé',
  'request.workflow.reject': 'Dossier rejeté',
  'assistant.accept': 'Assistant — proposition acceptée',
  'assistant.reject': 'Assistant — proposition rejetée',
  'assistant.modify': 'Assistant — proposition modifiée',
  'assistant.redo': 'Assistant — analyse relancée',
  'assistant.cancel': 'Assistant — proposition annulée',
  'ad.pricing_updated': 'Tarifs publicitaires mis à jour',
};

function displayAction(item: OperationItem): string {
  return ACTION_LABELS[item.action] || item.label || item.action;
}

const dateOnly = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('fr-FR');
};

const timeOnly = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
};

export function OperationsHistoryPage() {
  const { user } = useAuth();
  const currentYear = new Date().getFullYear();
  const [dayFilter, setDayFilter] = useState('');
  const [monthFilter, setMonthFilter] = useState('');
  const [mode, setMode] = useState<OperationMode>('all');
  const [date, setDate] = useState(today());
  const [month, setMonth] = useState(currentMonth());
  const [items, setItems] = useState<OperationItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [downloading, setDownloading] = useState(false);
  const [clearOpen, setClearOpen] = useState(false);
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
    }),
    [mode, date, month],
  );

  const queryTyped: Parameters<typeof operationsApi.list>[0] = query;

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await operationsApi.list(queryTyped);
      setItems(Array.isArray(res.items) ? res.items : []);
      setTotal(Number(res.total ?? 0));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Historique indisponible.');
    } finally {
      setLoading(false);
    }
  }, [query]);

  useEffect(() => { void load(); }, [load]);

  // Confirmation temporaire : le message disparaît automatiquement.
  useEffect(() => {
    if (!info) return;
    const timer = window.setTimeout(() => setInfo(''), 2000);
    return () => window.clearTimeout(timer);
  }, [info]);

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

  const deleteOne = async (item: OperationItem) => {
    setError('');
    try {
      await operationsApi.remove(item.id);
      setInfo('Opération supprimée définitivement.');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Suppression définitive impossible.');
    }
  };

  const clearAll = async () => {
    setClearing(true);
    setError('');
    try {
      await operationsApi.clear();
      setInfo('Toutes les opérations de votre historique sont supprimées définitivement.');
      setClearOpen(false);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Suppression définitive impossible.');
    } finally {
      setClearing(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Historique des opérations"
        subtitle={`Journal personnel de ${user?.firstName ?? ''} ${user?.lastName ?? ''} — chaque acteur ne consulte que ses propres opérations.`}
      >
        <div className="operations-head-actions">
          <Button variant="secondary" onClick={() => void download()} disabled={downloading || items.length === 0}>
            <Download size={15} /> {downloading ? 'Génération…' : 'PDF'}
          </Button>
          <button
            type="button"
            className="operations-trash"
            onClick={() => setClearOpen(true)}
            disabled={total === 0}
            title="Supprimer tout mon historique"
            aria-label="Supprimer tout mon historique"
          >
            <Trash2 size={17} />
          </button>
        </div>
      </PageHeader>

      {error ? <Alert kind="error">{error}</Alert> : null}
      {info ? <Alert kind="success">{info}</Alert> : null}

      <section className="operations-filters" aria-label="Filtres de l’historique">
        <div className="operations-filters__dropdowns">
          <label className="operations-filters__field">
            <span>Jour</span>
            <select value={dayFilter} onChange={(e) => setDayFilter(e.target.value)}>
              <option value="">Tous les jours</option>
              {Array.from({ length: 30 }, (_, i) => i + 1).map((d) => (
                <option key={d} value={String(d).padStart(2, '0')}>{d}</option>
              ))}
            </select>
          </label>
          <label className="operations-filters__field">
            <span>Mois</span>
            <select value={monthFilter} onChange={(e) => setMonthFilter(e.target.value)}>
              <option value="">Tous les mois</option>
              {['Janvier','Février','Mars','Avril','Mai','Juin','Juillet','Août','Septembre','Octobre','Novembre','Décembre'].map((m, i) => (
                <option key={m} value={String(i + 1).padStart(2, '0')}>{m}</option>
              ))}
            </select>
          </label>
        </div>
        <span className="operations-filters__count">
          <CalendarDays size={14} /> {total} opération{total > 1 ? 's' : ''}
        </span>
      </section>

      {loading ? <Spinner label="Chargement de votre historique…" /> : null}

      {!loading && items.length === 0 ? (
        <Empty>Aucune opération enregistrée pour cette période.</Empty>
      ) : null}

      {!loading && items.length > 0 ? (
        <div className="operations-table-wrap">
          <table className="operations-table">
            <thead>
              <tr>
                <th>Action</th>
                <th>Description</th>
                <th>Date</th>
                <th>Heure</th>
                <th className="operations-table__actions-head">Actions</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => {
                const detail = detailOf(item);
                return (
                  <tr key={item.id}>
                    <td data-label="Action">
                      <strong className="operations-label">{displayAction(item)}</strong>
                    </td>
                    <td data-label="Description">
                      <span className="operations-detail">
                        {detail && detail !== displayAction(item) ? detail : '—'}
                      </span>
                    </td>
                    <td data-label="Date"><span className="operations-date">{dateOnly(item.createdAt)}</span></td>
                    <td data-label="Heure"><span className="operations-date">{timeOnly(item.createdAt)}</span></td>
                    <td data-label="Actions">
                      <button
                        type="button"
                        className="operations-delete"
                        onClick={() => void deleteOne(item)}
                        title="Supprimer définitivement"
                        aria-label="Supprimer définitivement"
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
      ) : null}

      <Modal open={clearOpen} title="Supprimer tout l’historique" onClose={() => setClearOpen(false)}>
        <p>
          Cette action supprime définitivement <strong>{total}</strong> opération(s) de votre historique.
          Elle ne concernera que votre compte et ne modifie pas le journal d’audit de la plateforme.
        </p>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
          <Button variant="secondary" onClick={() => setClearOpen(false)}>Annuler</Button>
          <Button variant="danger" onClick={() => void clearAll()} disabled={clearing}>
            {clearing ? 'Suppression…' : 'Confirmer la suppression'}
          </Button>
        </div>
      </Modal>


    </>
  );
}
