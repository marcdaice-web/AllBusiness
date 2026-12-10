// Historique — journal complet des opérations du client, filtres combinables et corbeille.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArchiveRestore, History, Search, Trash2, X } from 'lucide-react';
import {
  kycApi,
  missionsApi,
  operationsApi,
  paymentsApi,
  receiptsApi,
  requestsApi,
  supportApi,
  type MissionDetail,
  type OperationItem,
  type PaymentItem,
  type ReceiptItem,
  type RequestItem,
  type SupportTicket,
} from '../../api/endpoints';
import {
  CAlert,
  CMobileCard,
  CEmpty,
  CPageHead,
  CSpinner,
  StatusBadge,
  errorMessage,
  formatFcfa,
  labelFor,
} from './client-ui';

type EntryType = 'demande' | 'mission' | 'validation' | 'paiement' | 'recu' | 'reclamation' | 'identification' | 'connexion';

interface HistoryEntry {
  id: string;
  type: EntryType;
  nature: string;
  description: string;
  reference: string;
  status: string;
  date: string;
  link?: string;
}

const TYPE_LABEL: Record<EntryType, string> = {
  demande: 'Demande',
  mission: 'Mission',
  validation: 'Validation',
  paiement: 'Paiement',
  recu: 'Reçu',
  reclamation: 'Réclamation',
  identification: 'Identification',
  connexion: 'Connexion',
};

const MONTHS = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];
const TRASH_KEY = 'ab_cp_history_trash';
const PURGED_KEY = 'ab_cp_history_purged';

function readList(key: string): string[] {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

function timeWithSeconds(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function dateOnly(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

export function ClientHistoryPage() {
  const navigate = useNavigate();
  const [entries, setEntries] = useState<HistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [filters, setFilters] = useState({ day: '', month: '', type: '', q: '' });
  const [trashMode, setTrashMode] = useState(false);
  const [trash, setTrash] = useState<string[]>(() => readList(TRASH_KEY));
  const [purged, setPurged] = useState<string[]>(() => readList(PURGED_KEY));

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [reqRes, misRes, payRes, recRes, ticketRes, kycRes, opsRes] = await Promise.all([
        requestsApi.list({ page: 1, pageSize: 100 }).catch(() => null),
        missionsApi.list({ page: 1, pageSize: 100 }).catch(() => null),
        paymentsApi.list({ page: 1, pageSize: 100 }).catch(() => null),
        receiptsApi.list({ page: 1, pageSize: 100 }).catch(() => null),
        supportApi.tickets({ pageSize: 100 }).catch(() => null),
        kycApi.me().catch(() => []),
        operationsApi.list({ mode: 'all', pageSize: 100 } as never).catch(() => null),
      ]);
      const requests: RequestItem[] = reqRes ? (Array.isArray(reqRes) ? reqRes : reqRes.items ?? []) : [];
      const missions: MissionDetail[] = misRes ? (Array.isArray(misRes) ? misRes : misRes.items ?? []) : [];
      const payments: PaymentItem[] = payRes ? (Array.isArray(payRes) ? payRes : payRes.items ?? []) : [];
      const receipts: ReceiptItem[] = recRes ? (Array.isArray(recRes) ? recRes : recRes.items ?? []) : [];
      const tickets: SupportTicket[] = ticketRes ? (Array.isArray(ticketRes) ? ticketRes : ticketRes.items ?? []) : [];
      const kycCases = Array.isArray(kycRes) ? kycRes : [];
      const operations: OperationItem[] = opsRes ? (Array.isArray(opsRes?.items) ? opsRes.items : []) : [];

      const all: HistoryEntry[] = [];
      for (const r of requests) {
        all.push({
          id: `demande:${r.publicId}`, type: 'demande', nature: 'Demande de service',
          description: `${r.reference || r.publicId} · ${r.title}`, reference: r.reference || r.publicId,
          status: r.status, date: r.createdAt, link: `/espace-entreprise/demandes/${r.publicId}`,
        });
      }
      for (const m of missions) {
        all.push({
          id: `mission:${m.publicId}`, type: 'mission', nature: 'Mission reçue',
          description: `${m.publicId} · ${m.title || 'Prestation'}`, reference: m.publicId,
          status: m.status, date: m.createdAt, link: `/espace-entreprise/missions/${m.publicId}`,
        });
        for (const h of m.history ?? []) {
          all.push({
            id: `validation:${m.publicId}:${h.id}`, type: 'validation', nature: 'Validation de mission',
            description: `${m.publicId} · ${labelFor('mission', h.toStatus)}`, reference: m.publicId,
            status: h.toStatus, date: h.createdAt, link: `/espace-entreprise/missions/${m.publicId}`,
          });
        }
      }
      for (const p of payments) {
        all.push({
          id: `paiement:${p.publicId}`, type: 'paiement', nature: 'Paiement',
          description: `${formatFcfa(p.amount)} · ${p.method === 'mtn_momo' ? 'MTN Mobile Money' : p.method === 'airtel_money' ? 'Airtel Money' : p.method}${p.missionPublicId ? ` · ${p.missionPublicId}` : ''}`,
          reference: p.internalReference || p.publicId, status: p.status, date: p.createdAt,
          link: '/espace-entreprise/paiements',
        });
      }
      for (const r of receipts) {
        all.push({
          id: `recu:${r.reference}`, type: 'recu', nature: 'Reçu émis',
          description: `${r.reference} · ${formatFcfa(r.amount)}`, reference: r.reference,
          status: String(r.status), date: r.issuedAt, link: '/espace-entreprise/paiements',
        });
      }
      for (const t of tickets) {
        all.push({
          id: `reclamation:${t.publicId}`, type: 'reclamation', nature: 'Réclamation',
          description: t.subject, reference: t.reference ?? t.publicId ?? '',
          status: t.status ?? '', date: t.createdAt, link: '/espace-entreprise/reclamations',
        });
      }
      for (const k of kycCases) {
        all.push({
          id: `identification:${k.publicId}`, type: 'identification', nature: 'Dossier d’identification',
          description: `${k.publicId} · ${labelFor('kyc', k.status)}`, reference: k.publicId,
          status: k.status, date: k.updatedAt ?? k.decidedAt ?? new Date().toISOString(), link: '/espace-entreprise/kyc',
        });
      }
      for (const o of operations) {
        if (!/^auth\./.test(o.action)) continue;
        all.push({
          id: `connexion:${o.id}`, type: 'connexion', nature: o.label || 'Connexion',
          description: `${o.description || o.label || o.action}`,
          reference: o.entityId || String(o.id), status: 'confirmed', date: o.createdAt,
          link: undefined,
        });
      }
      all.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
      setEntries(all);
      setError('');
    } catch (err) {
      setError(errorMessage(err, 'Votre historique est momentanément indisponible.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const persist = (key: string, list: string[]) => localStorage.setItem(key, JSON.stringify(list));

  const active = useMemo(() => entries.filter((e) => !trash.includes(e.id) && !purged.includes(e.id)), [entries, trash, purged]);
  const trashed = useMemo(() => entries.filter((e) => trash.includes(e.id)), [entries, trash]);

  const visible = useMemo(() => {
    const source = trashMode ? trashed : active;
    const q = filters.q.trim().toLowerCase();
    return source.filter((e) => {
      const d = new Date(e.date);
      if (filters.day && d.getDate() !== Number(filters.day)) return false;
      if (filters.month && d.getMonth() + 1 !== Number(filters.month)) return false;
      if (filters.type && e.type !== filters.type) return false;
      if (q && !`${e.nature} ${e.description} ${e.reference} ${e.status}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [trashMode, trashed, active, filters]);

  const removeOne = (id: string) => {
    const next = Array.from(new Set([...trash, id]));
    setTrash(next);
    persist(TRASH_KEY, next);
    setInfo('Entrée déplacée dans la corbeille. L’opération métier n’est pas supprimée.');
  };

  const restore = (id: string) => {
    const next = trash.filter((x) => x !== id);
    setTrash(next);
    persist(TRASH_KEY, next);
    setInfo('Entrée restaurée dans l’historique.');
  };

  const purge = (id: string) => {
    const nextTrash = trash.filter((x) => x !== id);
    const nextPurged = Array.from(new Set([...purged, id]));
    setTrash(nextTrash);
    setPurged(nextPurged);
    persist(TRASH_KEY, nextTrash);
    persist(PURGED_KEY, nextPurged);
    setInfo('Entrée supprimée définitivement de l’historique.');
  };

  const reset = () => setFilters({ day: '', month: '', type: '', q: '' });

  return (
    <>
      <CPageHead
        eyebrow="Journal"
        title="Historique"
        subtitle="Retrouvez vos demandes, missions, validations, paiements et réclamations. La suppression d’une ligne ne supprime jamais l’opération d’origine."
        actions={
          <button type="button" className={trashMode ? 'cp-btn cp-btn--primary' : 'cp-btn cp-btn--secondary'} onClick={() => setTrashMode((v) => !v)}>
            <Trash2 size={15} /> {trashMode ? 'Retour à l’historique' : `Corbeille (${trashed.length})`}
          </button>
        }
      />

      {error ? <CAlert kind="error">{error}</CAlert> : null}
      {info ? <CAlert kind="success">{info}</CAlert> : null}
      {trashMode ? <CAlert kind="warning">Corbeille : les entrées supprimées restent sans effet sur vos dossiers, missions et paiements réels.</CAlert> : null}

      <section className="cp-toolbar" aria-label="Filtres de l'historique">
        <label className="cp-field cp-field--wide">
          <span>Rechercher</span>
          <span className="cp-search">
            <Search size={15} />
            <input className="cp-input" value={filters.q} onChange={(e) => setFilters({ ...filters, q: e.target.value })} placeholder="Référence, description, statut…" />
          </span>
        </label>
        <label className="cp-field">
          <span>Jour</span>
          <select className="cp-select" value={filters.day} onChange={(e) => setFilters({ ...filters, day: e.target.value })}>
            <option value="">Tous</option>
            {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => <option key={d} value={d}>{d}</option>)}
          </select>
        </label>
        <label className="cp-field">
          <span>Mois</span>
          <select className="cp-select" value={filters.month} onChange={(e) => setFilters({ ...filters, month: e.target.value })}>
            <option value="">Tous</option>
            {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
          </select>
        </label>
        <label className="cp-field">
          <span>Type d'opération</span>
          <select className="cp-select" value={filters.type} onChange={(e) => setFilters({ ...filters, type: e.target.value })}>
            <option value="">Tous les types</option>
            {(Object.keys(TYPE_LABEL) as EntryType[]).map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
          </select>
        </label>
        <div className="cp-toolbar__actions">
          <button type="button" className="cp-btn cp-btn--secondary cp-toolbar__reset" onClick={reset}><X size={15} /> Réinitialiser</button>
        </div>
      </section>

      <div className="cp-between" style={{ marginBottom: 10 }}>
        <span className="cp-hint">{visible.length} opération{visible.length > 1 ? 's' : ''} {trashMode ? 'dans la corbeille' : 'dans l’historique'}</span>
        {!trashMode ? <span className="cp-hint">Suppression = mise en corbeille, sans impact sur l’opération.</span> : null}
      </div>

      {loading ? <CSpinner label="Chargement de l’historique…" /> : null}
      {!loading && visible.length === 0 ? (
        <CEmpty icon={trashMode ? Trash2 : History}>{trashMode ? 'La corbeille est vide.' : 'Aucune opération ne correspond à ces filtres.'}</CEmpty>
      ) : null}

      {!loading && visible.length > 0 ? (
        <>
          <div className="cp-table-wrap">
            <table className="cp-table">
              <thead>
                <tr>
                  <th>Nature</th>
                  <th>Description</th>
                  <th>Date</th>
                  <th>Heure</th>
                  <th>Statut</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((e) => (
                  <tr key={e.id}>
                    <td><span className="cp-badge cp-badge--info">{TYPE_LABEL[e.type]}</span></td>
                    <td>
                      <div className="is-strong">{e.nature}</div>
                      <div className="cp-hint">{e.description}</div>
                    </td>
                    <td className="is-muted">{dateOnly(e.date)}</td>
                    <td className="is-muted" style={{ fontVariantNumeric: 'tabular-nums' }}>{timeWithSeconds(e.date)}</td>
                    <td><StatusBadge status={e.status} label={labelFor('other', e.status)} /></td>
                    <td>
                      <div className="cp-row">
                        {e.link && !trashMode ? <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => navigate(e.link!)}>Ouvrir</button> : null}
                        {trashMode ? (
                          <>
                            <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" onClick={() => restore(e.id)}><ArchiveRestore size={13} /> Restaurer</button>
                            <button type="button" className="cp-btn cp-btn--danger cp-btn--sm" onClick={() => purge(e.id)}>Supprimer</button>
                          </>
                        ) : (
                          <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => removeOne(e.id)} title="Mettre en corbeille" aria-label="Mettre en corbeille">
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="cp-cards-mobile">
            {visible.map((e) => (
              <CMobileCard
                key={e.id}
                reference={`${TYPE_LABEL[e.type]} · ${dateOnly(e.date)} ${timeWithSeconds(e.date)}`}
                title={e.description}
                badge={<StatusBadge status={e.status} label={labelFor('other', e.status)} />}
                meta={<><span>{e.nature}</span><span>{e.reference}</span></>}
                action={trashMode ? (
                  <>
                    <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" onClick={() => restore(e.id)}>Restaurer</button>
                    <button type="button" className="cp-btn cp-btn--danger cp-btn--sm" onClick={() => purge(e.id)}>Supprimer</button>
                  </>
                ) : (
                  <>
                    {e.link ? <button type="button" className="cp-btn cp-btn--ghost cp-btn--sm" onClick={() => navigate(e.link!)}>Ouvrir</button> : null}
                    <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" onClick={() => removeOne(e.id)}><Trash2 size={13} /> Corbeille</button>
                  </>
                )}
              />
            ))}
          </div>
        </>
      ) : null}

    </>
  );
}
