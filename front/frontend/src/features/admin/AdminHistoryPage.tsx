// Historique centralisé de l'administrateur principal — trois filtres
// (jour, mois, type d'action), catégories cliquables, export PDF et corbeille
// de 30 jours restaurable. Aucune recherche ni bouton « Actualiser ».
import { useCallback, useEffect, useState } from 'react';
import {
  ArchiveRestore, ArrowLeft, ArrowRight, Clock3, Download, Headphones, ShieldCheck, Trash2, UserCog, Wallet,
} from 'lucide-react';
import { ApiError } from '../../api/client';
import { adminApi, type AdminHistoryCategory, type AdminHistoryItem, type AdminTrashItem } from '../../api/endpoints';
import { Alert, Button, Empty, PageHeader, Select, Spinner } from '../../components/ui';
import { formatDateTime } from '../../common/format';
import { useAutoDismiss } from '../../common/hooks/useAutoDismiss';
import './admin-space.css';

const CATEGORIES: { value: AdminHistoryCategory; label: string; hint: string; icon: typeof UserCog; tone: string }[] = [
  { value: 'admin', label: 'Administrateur', hint: 'Opérations de l’administration', icon: UserCog, tone: 'blue' },
  { value: 'agent_call', label: 'Agent du centre d’appel', hint: 'Toutes ses opérations', icon: Headphones, tone: 'amber' },
  { value: 'ops_manager', label: 'Responsable des opérations', hint: 'Toutes ses opérations', icon: ShieldCheck, tone: 'green' },
  { value: 'finance_validator', label: 'Responsable financier', hint: 'Toutes ses opérations', icon: Wallet, tone: 'violet' },
];

const MONTHS = [
  'Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin',
  'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre',
];

const ACTION_TYPES = [
  { value: 'all', label: 'Toutes les actions' },
  { value: 'login', label: 'Connexion' },
  { value: 'logout', label: 'Déconnexion' },
  { value: 'create', label: 'Création' },
  { value: 'update', label: 'Modification' },
  { value: 'delete', label: 'Suppression' },
];

const RESULT_META: Record<string, { label: string; className: string }> = {
  success: { label: 'Réussie', className: 'adm-pill--ok' },
  denied: { label: 'Refusée', className: 'adm-pill--danger' },
  error: { label: 'Erreur', className: 'adm-pill--warn' },
};

function asItems<T>(res: T[] | { items: T[] }): T[] {
  return Array.isArray(res) ? res : res.items ?? [];
}

export function AdminHistoryPage() {
  const [category, setCategory] = useState<AdminHistoryCategory>('admin');
  const [view, setView] = useState<'history' | 'trash'>('history');
  const [rows, setRows] = useState<AdminHistoryItem[]>([]);
  const [trash, setTrash] = useState<AdminTrashItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [day, setDay] = useState('');
  const [month, setMonth] = useState('');
  const [actionType, setActionType] = useState('all');

  useAutoDismiss(notice, setNotice);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    try {
      const res = await adminApi.history({
        category,
        page: 1,
        pageSize: 100,
        ...(day ? { day } : {}),
        ...(month ? { month } : {}),
        ...(actionType !== 'all' ? { actionType } : {}),
      });
      setRows(asItems(res));
      setError('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'L’historique est indisponible.');
    } finally {
      setLoading(false);
    }
  }, [category, day, month, actionType]);

  const loadTrash = useCallback(async () => {
    setLoading(true);
    try {
      setTrash(await adminApi.trash());
      setError('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'La corbeille est indisponible.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (view === 'trash') void loadTrash();
    else void loadHistory();
  }, [view, loadHistory, loadTrash]);

  const restore = async (item: AdminTrashItem) => {
    if (!window.confirm(`Restaurer « ${item.label} » ?`)) return;
    setError('');
    try {
      await adminApi.restoreTrash(item.publicId);
      setNotice('Élément restauré.');
      await loadTrash();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Restauration impossible.');
    }
  };

  const purge = async (item: AdminTrashItem) => {
    if (!window.confirm(`Supprimer définitivement « ${item.label} » ? Cette action est irréversible.`)) return;
    setError('');
    try {
      await adminApi.purgeTrash(item.publicId);
      setNotice('Élément supprimé définitivement.');
      await loadTrash();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Suppression impossible.');
    }
  };

  const deleteHistory = async (item: AdminHistoryItem) => {
    setError('');
    try {
      await adminApi.deleteHistory(item.id);
      setNotice('Opération archivée.');
      await loadHistory();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Suppression impossible.');
    }
  };

  const exportPdf = async () => {
    setError('');
    try {
      await adminApi.historyPdf({
        category,
        ...(day ? { day } : {}),
        ...(month ? { month } : {}),
        ...(actionType !== 'all' ? { actionType } : {}),
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Export PDF impossible.');
    }
  };

  return (
    <div className="adm-page">
      <PageHeader
        title={view === 'trash' ? 'Archivage' : 'Historique'}
      >
        {view === 'history' ? (
          <Button
            className="adm-archive-btn"
            onClick={() => setView('trash')}
          >
            <ArrowRight size={15} /> Archivage
          </Button>
        ) : (
          <Button
            className="adm-back-btn"
            onClick={() => setView('history')}
          >
            <ArrowLeft size={15} /> Retour à l’historique
          </Button>
        )}
        <Button onClick={() => void exportPdf()}><Download size={15} /> Exporter en PDF</Button>
      </PageHeader>

      {error ? <Alert kind="error">{error}</Alert> : null}
      {notice ? <Alert kind="success">{notice}</Alert> : null}

      {view === 'history' ? (
        <>
          <div className="adm-category-grid">
            {CATEGORIES.map((cat) => {
              const Icon = cat.icon;
              return (
                <button
                  key={cat.value}
                  type="button"
                  className={`adm-category${category === cat.value ? ' is-active' : ''}`}
                  onClick={() => setCategory(cat.value)}
                >
                  <span className={`adm-stat__icon adm-stat--${cat.tone}`}><Icon size={17} /></span>
                  <span className="adm-category__body">
                    <b>{cat.label}</b>
                    <small>{cat.hint}</small>
                  </span>
                </button>
              );
            })}
          </div>

          <section className="adm-toolbar">
            <div className="adm-toolbar__select">
              <Select
                label="Jour"
                value={day}
                onChange={setDay}
                allowEmpty
                emptyLabel="Tous les jours"
                options={Array.from({ length: 31 }, (_, i) => ({ value: String(i + 1), label: `${i + 1}` }))}
              />
            </div>
            <div className="adm-toolbar__select">
              <Select
                label="Mois"
                value={month}
                onChange={setMonth}
                allowEmpty
                emptyLabel="Tous les mois"
                options={MONTHS.map((label, i) => ({ value: String(i + 1), label }))}
              />
            </div>
            <div className="adm-toolbar__select" style={{ flexBasis: 200, width: 200 }}>
              <Select
                label="Type d’action"
                value={actionType}
                onChange={setActionType}
                options={ACTION_TYPES}
              />
            </div>
          </section>

          {loading ? <Spinner label="Chargement de l’historique…" /> : null}
          {!loading && rows.length === 0 ? <Empty>Aucune opération pour cette catégorie et ces filtres.</Empty> : null}

          {!loading && rows.length > 0 ? (
            <div className="adm-table-wrap">
              <table className="adm-table">
                <thead>
                  <tr>
                    <th>Opération</th>
                    <th>Date</th>
                    <th>Statut</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((item) => {
                    const result = RESULT_META[item.result] ?? { label: item.result, className: 'adm-pill--neutral' };
                    return (
                      <tr key={item.id}>
                        <td data-label="Opération" className="is-strong">{item.label}</td>
                        <td data-label="Date" className="is-muted">{formatDateTime(item.createdAt)}</td>
                        <td data-label="Statut"><span className={`adm-pill ${result.className}`}>{result.label}</span></td>
                        <td data-label="Actions" style={{ textAlign: 'right' }}>
                          <Button variant="danger" className="btn--sm" onClick={() => void deleteHistory(item)}>
                            <Trash2 size={14} />
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : null}
        </>
      ) : (
        <>
          <div className="adm-stats">
            <div className="adm-stat adm-stat--blue">
              <span className="adm-stat__icon"><Trash2 size={18} /></span>
              <strong className="adm-stat__value">{trash.length}</strong>
              <span className="adm-stat__label">Éléments en corbeille</span>
              <span className="adm-stat__foot">Consultables et restaurables</span>
            </div>
            <div className="adm-stat adm-stat--amber">
              <span className="adm-stat__icon"><Clock3 size={18} /></span>
              <strong className="adm-stat__value">
                {trash[0] ? formatDateTime(trash[0].deletedAt).split(' ')[0] : '—'}
              </strong>
              <span className="adm-stat__label">Dernière suppression</span>
              <span className="adm-stat__foot">Auteur et origine conservés</span>
            </div>
            <div className="adm-stat adm-stat--green">
              <span className="adm-stat__icon"><ArchiveRestore size={18} /></span>
              <strong className="adm-stat__value">30 j</strong>
              <span className="adm-stat__label">Conservation avant purge</span>
              <span className="adm-stat__foot">Purge automatique ensuite</span>
            </div>
          </div>

          {loading ? <Spinner label="Chargement de la corbeille…" /> : null}
          {!loading && trash.length === 0 ? <Empty>La corbeille est vide.</Empty> : null}

          {!loading && trash.length > 0 ? (
            <div className="adm-table-wrap">
              <table className="adm-table">
                <thead>
                  <tr>
                    <th>Élément supprimé</th>
                    <th>Type</th>
                    <th>Auteur de la suppression</th>
                    <th>Supprimé le</th>
                    <th>Purge automatique</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {trash.map((item) => (
                    <tr key={item.publicId}>
                      <td data-label="Élément supprimé">
                        <div className="is-strong">{item.label}</div>
                        <div className="is-ref">{item.entityId}</div>
                      </td>
                      <td data-label="Type" className="is-muted">{item.entityType}</td>
                      <td data-label="Auteur">
                        <div>{item.authorName || '—'}</div>
                        <div className="is-muted">{item.authorEmail ?? ''}</div>
                      </td>
                      <td data-label="Supprimé le" className="is-muted">{formatDateTime(item.deletedAt)}</td>
                      <td data-label="Purge" className="is-muted">{formatDateTime(item.purgeAfter)}</td>
                      <td data-label="Actions">
                        <div className="adm-table__actions">
                          <Button variant="secondary" className="btn--sm" onClick={() => void restore(item)}>
                            <ArchiveRestore size={14} /> Restaurer
                          </Button>
                          <Button variant="danger" className="btn--sm" onClick={() => void purge(item)}>
                            <Trash2 size={14} />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}

        </>
      )}
    </div>
  );
}
