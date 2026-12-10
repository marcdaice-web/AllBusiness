// Publications — gestion complète : filtres alignés, tableau structuré et workflow.
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiError } from '../../api/client';
import { catalogApi, productsApi, usersApi, type AdminUser, type CatalogNode, type ProductItem } from '../../api/endpoints';
import { formatFcfa, formatDateTime } from '../../common/format';
import { Alert, Badge, Button, DataTable, Empty, Input, Modal, PageHeader, Select, Spinner, Textarea } from '../../components/ui';
import { ArrowRight, CheckCircle2, Clock3, Eye, EyeOff, Package, Pencil, Plus, Power, RefreshCcw, Search, Trash2, X, XCircle } from 'lucide-react';
import { ProductImage } from './ProductImage';
import { isPhotograph, realPhotoForProduct } from '../client-particulier/public-showcase';
import { resolveApiUrl } from '../../api/client';

function publicationImage(p: ProductItem): string {
  const own = resolveApiUrl(p.imageUrl);
  if (isPhotograph(own)) return own as string;
  return realPhotoForProduct(p.name, p.categoryName) ?? own ?? '/img/produits/placeholder.svg';
}
import { useAutoDismiss } from '../../common/hooks/useAutoDismiss';
import './products.css';
import '../admin/admin-space.css';

const STATUS_LABELS: Record<string, string> = {
  pending_review: 'En attente',
  published: 'Approuvée',
  rejected: 'Rejetée',
  draft: 'Brouillon',
  archived: 'Archive',
};

const OWNERSHIP_LABELS: Record<string, string> = {
  personal: 'Personnel',
  shop: 'Boutique',
  other: 'Autre',
};

export function PublicationsReviewPage() {
  const [tab, setTab] = useState<'pending_review' | 'published' | 'rejected'>('published');
  const [rows, setRows] = useState<ProductItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [search, setSearch] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [counts, setCounts] = useState({ published: 0, pending_review: 0, rejected: 0 });

  useAutoDismiss(info, setInfo);

  // Filter state
  const [filterCategory, setFilterCategory] = useState<number | null>(null);
  const [filterPeriod, setFilterPeriod] = useState<'week' | 'month' | 'quarter' | 'year' | 'all'>('month');

  // detail
  const [detail, setDetail] = useState<ProductItem | null>(null);
  // edit
  const [editing, setEditing] = useState<ProductItem | null>(null);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editPrice, setEditPrice] = useState('');
  const [editSaving, setEditSaving] = useState(false);
  // reject
  const [rejecting, setRejecting] = useState<ProductItem | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectError, setRejectError] = useState('');
  // delete
  const [deleting, setDeleting] = useState<ProductItem | null>(null);
  const [deletePwd, setDeletePwd] = useState('');
  const [showDeletePwd, setShowDeletePwd] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  // create
  const [creating, setCreating] = useState(false);
  const [createName, setCreateName] = useState('');
  const [createDesc, setCreateDesc] = useState('');
  const [createPrice, setCreatePrice] = useState('');
  const [createSaving, setCreateSaving] = useState(false);
  const [createOwner, setCreateOwner] = useState('');
  const [createCategory, setCreateCategory] = useState<number | null>(null);
  const [sellers, setSellers] = useState<AdminUser[]>([]);
  const [categories, setCategories] = useState<{ id: number; label: string }[]>([]);

  useEffect(() => {
    void usersApi.list({ role: 'vendeur', pageSize: 100 })
      .then((res) => setSellers(Array.isArray(res) ? res : res.items ?? []))
      .catch(() => setSellers([]));
    void productsApi.categories()
      .then((tree: CatalogNode[]) => {
        const flat: { id: number; label: string }[] = [];
        const walk = (nodes: CatalogNode[], depth: number) => {
          for (const n of nodes) {
            flat.push({ id: n.id, label: `${'— '.repeat(depth)}${n.name}` });
            if (n.children?.length) walk(n.children, depth + 1);
          }
        };
        walk(tree, 0);
        setCategories(flat);
      })
      .catch(() => setCategories([]));
  }, []);

  const load = useCallback(async (status: typeof tab) => {
    setLoading(true);
    try {
      const [current, published, pending, rejected] = await Promise.all([
        productsApi.listForReview(status),
        productsApi.listForReview('published').catch(() => []),
        productsApi.listForReview('pending_review').catch(() => []),
        productsApi.listForReview('rejected').catch(() => []),
      ]);
      setRows(Array.from(current));
      setCounts({
        published: Array.from(published).length,
        pending_review: Array.from(pending).length,
        rejected: Array.from(rejected).length,
      });
      setError('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Publications indisponibles.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(tab); }, [load, tab]);

  const needle = search.trim().toLowerCase();
  const filtered = rows.filter((p) => {
    if (!needle) return true;
    return p.name.toLowerCase().includes(needle)
      || (p.description ?? '').toLowerCase().includes(needle)
      || (p.seller?.name ?? '').toLowerCase().includes(needle);
  });

  // Filtre catégorie / secteur
  const categoryFiltered = filtered.filter((p) => {
    if (filterCategory === null) return true;
    return p.categoryId === filterCategory;
  });

  // Filtre période (sur la date de création)
  const periodFiltered = categoryFiltered.filter((p) => {
    if (filterPeriod === 'all') return true;
    const date = p.createdAt ? new Date(p.createdAt) : new Date();
    const now = new Date();
    const diffDays = (now.getTime() - date.getTime()) / (1000 * 60 * 60 * 24);
    const limit = filterPeriod === 'week' ? 7 : filterPeriod === 'month' ? 30 : filterPeriod === 'quarter' ? 90 : 365;
    return diffDays >= 0 && diffDays < limit;
  });

  const resetFilters = () => {
    setSearchInput('');
    setSearch('');
    setFilterCategory(null);
    setFilterPeriod('month');
  };

  const review = async (publicId: string, action: 'approve' | 'reject', reason?: string) => {
    setBusyId(publicId);
    setError(''); setInfo('');
    try {
      await productsApi.review(publicId, { action, reason });
      setInfo(action === 'approve' ? 'Publication approuvée.' : 'Publication rejetée avec motif.');
      setRejecting(null); setRejectReason(''); setRejectError('');
      void load(tab);
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'Décision impossible.';
      if (action === 'reject') setRejectError(message); else setError(message);
    } finally {
      setBusyId(null);
    }
  };

  const saveEdit = async () => {
    if (!editing) return;
    setEditSaving(true); setError(''); setInfo('');
    try {
      await productsApi.update(editing.publicId, {
        name: editName.trim(),
        description: editDesc.trim(),
        priceFcfa: Number(editPrice),
      } as any);
      setInfo('Publication mise à jour.');
      setEditing(null);
      void load(tab);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Modification refusée.');
    } finally {
      setEditSaving(false);
    }
  };

  const remove = async () => {
    if (!deleting) return;
    setDeleteBusy(true); setError(''); setInfo('');
    try {
      await productsApi.remove(deleting.publicId, deletePwd);
      setInfo('Publication supprimée.');
      setDeleting(null);
      setDeletePwd('');
      setShowDeletePwd(false);
      void load(tab);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Suppression refusée.');
    } finally {
      setDeleteBusy(false);
    }
  };

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateSaving(true); setError(''); setInfo('');
    try {
      await productsApi.create({
        name: createName.trim(),
        description: createDesc.trim(),
        priceFcfa: Number(createPrice),
        ...(createOwner ? { ownerPublicId: createOwner } : {}),
        ...(createCategory !== null ? { categoryId: createCategory } : {}),
      });
      setInfo('Publication créée et publiée immédiatement.');
      setCreating(false);
      setCreateName(''); setCreateDesc(''); setCreatePrice(''); setCreateOwner(''); setCreateCategory(null);
      // La publication créée par l'administrateur est approuvée : on affiche cet onglet.
      setTab('published');
      void load('published');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Création refusée.');
    } finally {
      setCreateSaving(false);
    }
  };

  return (
    <>
      <PageHeader title="Publications et publicités" subtitle="Créer, modifier, valider, supprimer et gérer les publications de la plateforme.">
        <Button onClick={() => setCreating(true)}><Plus size={16} /> Créer une publication</Button>
        <Link to="/gestion-publicites" className="btn btn--secondary pub-ads-link">
          Publicités et tarifs <ArrowRight size={15} />
        </Link>
      </PageHeader>

      {error ? <Alert kind="error">{error}</Alert> : null}
      {info ? <Alert kind="success">{info}</Alert> : null}

      {/* Badges de statut cliquables : chaque badge charge réellement les publications correspondantes. */}
      <div className="adm-stats pub-badges" role="tablist" aria-label="Statut des publications" style={{ marginBottom: 14 }}>
        {([
          { key: 'published', label: 'Approuvées', tone: 'green', icon: CheckCircle2, hint: 'Publications en ligne' },
          { key: 'pending_review', label: 'En attente', tone: 'amber', icon: Clock3, hint: 'À examiner' },
          { key: 'rejected', label: 'Rejetées', tone: 'red', icon: XCircle, hint: 'Motifs conservés' },
        ] as const).map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={tab === t.key}
              className={`adm-stat adm-stat--${t.tone}${tab === t.key ? ' is-active' : ''}`}
              onClick={() => { setTab(t.key); setFilterCategory(null); }}
            >
              <span className="adm-stat__icon"><Icon size={18} /></span>
              <strong className="adm-stat__value">{counts[t.key]}</strong>
              <span className="adm-stat__label">{t.label}</span>
              <span className="adm-stat__foot">{t.hint}</span>
            </button>
          );
        })}
      </div>

      {/* Filtres alignés sur une même ligne, comme le catalogue des secteurs. */}
      <section className="card pub-filters" style={{ marginTop: 12 }}>
        <div className="pub-filters__search">
          <Input label="Recherche" value={searchInput} onChange={setSearchInput} placeholder="Nom, description, vendeur…" />
        </div>
        <div className="pub-filters__actions">
          <Button variant="primary" onClick={() => setSearch(searchInput.trim())}><Search size={15} /> Rechercher</Button>
          <Button variant="secondary" onClick={resetFilters}><RefreshCcw size={15} /> Réinitialiser</Button>
        </div>
        <div className="pub-filters__select">
          <Select
            label="Catégorie"
            value={filterCategory !== null ? String(filterCategory) : ''}
            onChange={(v) => setFilterCategory(v ? Number(v) : null)}
            options={categories.map((c) => ({ value: String(c.id), label: c.label }))}
            allowEmpty
            emptyLabel="Toutes"
          />
        </div>
        <div className="pub-filters__select pub-filters__select--period">
          <Select
            label="Période"
            value={filterPeriod}
            onChange={(v) => setFilterPeriod((v || 'month') as typeof filterPeriod)}
            options={[
              { value: 'week', label: 'Cette semaine' },
              { value: 'month', label: 'Ce mois' },
              { value: 'quarter', label: 'Trimestre' },
              { value: 'year', label: 'Cette année' },
              { value: 'all', label: 'Toute période' },
            ]}
          />
        </div>
      </section>

      {loading ? <Spinner label="Chargement des publications…" /> : null}

      {!loading && periodFiltered.length === 0 ? (
        <Empty>
          {search.trim() || filterCategory !== null || filterPeriod !== 'all'
            ? 'Aucune publication ne correspond à ces critères.'
            : 'Aucune publication pour ce statut.'}
        </Empty>
      ) : null}

      {!loading && periodFiltered.length > 0 ? (
        <div className="publications-table">
          <p className="publications-table__count">
            {periodFiltered.length} publication{periodFiltered.length > 1 ? 's' : ''} affichée{periodFiltered.length > 1 ? 's' : ''}
          </p>
          <DataTable
            columns={[
              { key: 'publication', header: 'Publication' },
              { key: 'type', header: 'Type' },
              { key: 'author', header: 'Auteur' },
              { key: 'category', header: 'Catégorie / secteur' },
              { key: 'date', header: 'Date de publication' },
              { key: 'status', header: 'Statut' },
              { key: 'actions', header: 'Actions' },
            ]}
            rows={periodFiltered.map((p) => [
              <div className="pub-cell" key={`c-${p.publicId}`}>
                <ProductImage className="pub-thumb" src={publicationImage(p)} alt={p.name} />
                <div className="pub-cell__text">
                  <strong className="pub-cell__name">{p.name}</strong>
                  {p.description ? <span className="pub-cell__desc">{p.description}</span> : null}
                  <span className="pub-cell__price">{formatFcfa(p.priceFcfa)}</span>
                </div>
              </div>,
              <span className="pub-type" key={`t-${p.publicId}`}>
                {p.ownership ? OWNERSHIP_LABELS[p.ownership] ?? p.ownership : '—'}
              </span>,
              <span className="pub-author" key={`a-${p.publicId}`}>{p.seller?.name ?? 'ALL BUSINESS'}</span>,
              <span className="pub-category" key={`cat-${p.publicId}`}>{p.categoryName ?? '—'}</span>,
              <span className="pub-date" key={`d-${p.publicId}`}>
                {p.createdAt ? formatDateTime(p.createdAt) : '—'}
              </span>,
              <Badge key={`s-${p.publicId}`} status={p.status} label={STATUS_LABELS[p.status] ?? p.status} />,
              <div className="pub-actions" key={`act-${p.publicId}`}>
                <Button variant="secondary" className="btn--sm pub-icon-btn" title="Consulter" onClick={() => setDetail(p)}>
                  <Eye size={15} />
                </Button>
                <Button
                  variant="secondary"
                  className="btn--sm pub-icon-btn"
                  title="Modifier"
                  onClick={() => { setEditing(p); setEditName(p.name); setEditDesc(p.description); setEditPrice(String(p.priceFcfa)); }}
                >
                  <Pencil size={15} />
                </Button>
                {p.status === 'pending_review' ? (
                  <>
                    <Button
                      variant="secondary"
                      className="btn--sm pub-icon-btn pub-icon-btn--ok"
                      title="Approuver"
                      disabled={busyId === p.publicId}
                      onClick={() => void review(p.publicId, 'approve')}
                    >
                      <Power size={15} />
                    </Button>
                    <Button
                      variant="danger"
                      className="btn--sm pub-icon-btn"
                      title="Rejeter"
                      disabled={busyId === p.publicId}
                      onClick={() => { setRejecting(p); setRejectReason(''); setRejectError(''); }}
                    >
                      <X size={15} />
                    </Button>
                  </>
                ) : null}
                <Button
                  variant="danger"
                  className="btn--sm pub-icon-btn"
                  title="Supprimer"
                  onClick={() => setDeleting(p)}
                >
                  <Trash2 size={15} />
                </Button>
              </div>,
            ])}
          />
        </div>
      ) : null}

      {/* Consultation */}
      <Modal open={detail !== null} title={detail?.name ?? ''} onClose={() => setDetail(null)}>
        {detail ? (
          <div className="pub-detail">
            <ProductImage className="pub-detail__image" src={publicationImage(detail)} alt={detail.name} />
            <p className="pub-detail__desc">{detail.description || 'Aucune description.'}</p>
            <dl className="pub-detail__grid">
              <div><dt>Prix</dt><dd>{formatFcfa(detail.priceFcfa)}</dd></div>
              <div><dt>Type</dt><dd>{detail.ownership ? OWNERSHIP_LABELS[detail.ownership] ?? detail.ownership : '—'}</dd></div>
              <div><dt>Vendeur</dt><dd>{detail.seller?.name ?? 'ALL BUSINESS'}</dd></div>
              <div><dt>Catégorie</dt><dd>{detail.categoryName ?? '—'}</dd></div>
              <div><dt>Statut</dt><dd><Badge status={detail.status} label={STATUS_LABELS[detail.status] ?? detail.status} /></dd></div>
              <div><dt>Créée le</dt><dd>{detail.createdAt ? formatDateTime(detail.createdAt) : '—'}</dd></div>
            </dl>
            {detail.reviewReason ? <p className="pub-detail__reason"><strong>Motif :</strong> {detail.reviewReason}</p> : null}
          </div>
        ) : null}
      </Modal>

      {/* Modification */}
      <Modal open={editing !== null} title={`Modifier — ${editing?.name ?? ''}`} onClose={() => setEditing(null)}>
        <Input label="Nom" value={editName} onChange={setEditName} required />
        <Input label="Description" value={editDesc} onChange={setEditDesc} />
        <Input label="Prix (FCFA)" type="number" value={editPrice} onChange={setEditPrice} required />
        <div className="pub-modal-actions">
          <Button onClick={() => void saveEdit()} disabled={editSaving}>{editSaving ? 'Enregistrement…' : 'Enregistrer'}</Button>
          <Button variant="ghost" onClick={() => setEditing(null)}>Annuler</Button>
        </div>
      </Modal>

      {/* Rejet : motif saisi dans une modale, plus dans la cellule du tableau. */}
      <Modal open={rejecting !== null} title={`Rejeter — ${rejecting?.name ?? ''}`} onClose={() => setRejecting(null)}>
        <Textarea label="Motif du rejet" value={rejectReason} onChange={setRejectReason} rows={3} required placeholder="Expliquez au vendeur ce qui doit être corrigé…" />
        {rejectError ? <Alert kind="error">{rejectError}</Alert> : null}
        <div className="pub-modal-actions">
          <Button
            variant="danger"
            disabled={busyId === rejecting?.publicId || rejectReason.trim().length < 3}
            onClick={() => rejecting && void review(rejecting.publicId, 'reject', rejectReason.trim())}
          >
            Confirmer le rejet
          </Button>
          <Button variant="ghost" onClick={() => setRejecting(null)}>Annuler</Button>
        </div>
      </Modal>

      {/* Suppression */}
      <Modal open={deleting !== null} title={`Supprimer — ${deleting?.name ?? ''}`} onClose={() => { setDeleting(null); setDeletePwd(''); setShowDeletePwd(false); }}>
        <p>Confirmer la suppression définitive de cette publication ?</p>
        <div className="field">
          <label htmlFor="pub-delete-password">Mot de passe administrateur *</label>
          <div className="pw-input-row">
            <input
              id="pub-delete-password"
              type={showDeletePwd ? 'text' : 'password'}
              value={deletePwd}
              required
              autoComplete="current-password"
              onChange={(e) => setDeletePwd(e.target.value)}
            />
            <button type="button" className="pw-visibility" onClick={() => setShowDeletePwd((v) => !v)}>
              {showDeletePwd ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          </div>
        </div>
        <div className="pub-modal-actions">
          <Button variant="danger" onClick={() => void remove()} disabled={deleteBusy || !deletePwd}>{deleteBusy ? 'Suppression…' : 'Supprimer'}</Button>
          <Button variant="ghost" onClick={() => { setDeleting(null); setDeletePwd(''); setShowDeletePwd(false); }}>Annuler</Button>
        </div>
      </Modal>

      {/* Création */}
      <Modal open={creating} title="Nouvelle publication" onClose={() => setCreating(false)}>
        <form onSubmit={create}>
          <Input label="Nom" value={createName} onChange={setCreateName} required />
          <Input label="Description" value={createDesc} onChange={setCreateDesc} required />
          <Input label="Prix (FCFA)" type="number" value={createPrice} onChange={setCreatePrice} required />
          <Select
            label="Vendeur propriétaire"
            value={createOwner}
            onChange={setCreateOwner}
            options={sellers.map((s) => ({ value: s.publicId, label: `${s.firstName ?? ''} ${s.lastName ?? ''}`.trim() || s.email || s.publicId }))}
            allowEmpty
            emptyLabel="Publication ALL BUSINESS (aucun vendeur)"
          />
          <Select
            label="Catégorie / secteur"
            value={createCategory !== null ? String(createCategory) : ''}
            onChange={(v) => setCreateCategory(v ? Number(v) : null)}
            options={categories.map((c) => ({ value: String(c.id), label: c.label }))}
            allowEmpty
            emptyLabel="Non précisé"
          />
          <div className="pub-modal-actions">
            <Button type="submit" disabled={createSaving}>{createSaving ? 'Création…' : 'Créer'}</Button>
            <Button variant="ghost" onClick={() => setCreating(false)}>Annuler</Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
