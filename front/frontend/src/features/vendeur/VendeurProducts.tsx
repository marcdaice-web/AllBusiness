// Espace vendeur — Mes produits : badges, recherche, filtres, tableau, export PDF
// et accès au formulaire dédié (ajout / modification) ou à la fiche de consultation.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft, Download, Eye, ImageOff, Pencil, RotateCcw, Search, Trash2,
} from 'lucide-react';
import { ApiError } from '../../api/client';
import { productsApi, type CatalogNode, type ProductItem } from '../../api/endpoints';
import { formatFcfa } from '../../common/format';
import { AgentSpinner } from '../agent-centre-appel/agent-ui';
import { ProductImage } from '../products/ProductImage';
import {
  categoryLabel, stockState, STOCK_LABEL, statusMeta,
} from './vendeur-product-ui';
import '../client-particulier/client-particulier.css';
import '../agent-centre-appel/agent-centre-appel.css';
import '../operations-manager/operations-manager.css';
import './vendeur.css';
import './vendeur-products.css';

const REFUSED_STATUSES = ['rejected', 'archived'];

export function VendeurProducts() {
  const navigate = useNavigate();
  const [rows, setRows] = useState<ProductItem[]>([]);
  const [sectors, setSectors] = useState<CatalogNode[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);

  const [query, setQuery] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [subCategoryId, setSubCategoryId] = useState('');
  const [status, setStatus] = useState('');
  const [stock, setStock] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [res, tree] = await Promise.all([productsApi.mine(), productsApi.categories()]);
      setRows(Array.isArray(res) ? res : []);
      setSectors(Array.isArray(tree) ? tree.filter((s) => s.status === 'active') : []);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Vos produits sont indisponibles.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const selectedCategory = useMemo(
    () => sectors.find((s) => String(s.id) === categoryId) ?? null,
    [sectors, categoryId],
  );

  const stats = useMemo(() => ({
    total: rows.length,
    published: rows.filter((p) => p.status === 'published').length,
    pending: rows.filter((p) => p.status === 'pending_review').length,
    refused: rows.filter((p) => REFUSED_STATUSES.includes(p.status)).length,
  }), [rows]);

  const filtered = useMemo(() => {
    const q = searchTerm.toLowerCase();
    return rows.filter((p) => {
      if (q && !p.name.toLowerCase().includes(q) && !p.publicId.toLowerCase().includes(q)) return false;
      if (status && p.status !== status) return false;
      if (categoryId) {
        const category = p.categoryId ? String(p.categoryId) : '';
        const rootMatch = category === categoryId;
        const childMatch = selectedCategory?.children?.some((c) => String(c.id) === category) ?? false;
        if (!rootMatch && !childMatch) return false;
      }
      if (subCategoryId && String(p.categoryId ?? '') !== subCategoryId) return false;
      if (stock) {
        const state = stockState(p);
        if (stock === 'available' && state === 'out_of_stock') return false;
        if (stock === 'out' && state !== 'out_of_stock') return false;
        if (stock === 'low' && state !== 'low') return false;
      }
      return true;
    });
  }, [rows, searchTerm, status, categoryId, subCategoryId, stock, selectedCategory]);

  const resetFilters = () => {
    setQuery('');
    setSearchTerm('');
    setCategoryId('');
    setSubCategoryId('');
    setStatus('');
    setStock('');
  };

  const remove = async (product: ProductItem) => {
    if (!window.confirm(`Supprimer définitivement « ${product.name} » de vos produits ?`)) return;
    setBusy(true);
    setError('');
    try {
      await productsApi.remove(product.publicId);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Suppression impossible.');
    } finally {
      setBusy(false);
    }
  };

  const exportPdf = async () => {
    setPdfBusy(true);
    setError('');
    try {
      await productsApi.exportMinePdf({
        q: searchTerm || undefined,
        categoryId: categoryId ? Number(categoryId) : undefined,
        subCategoryId: subCategoryId ? Number(subCategoryId) : undefined,
        status: status || undefined,
        stock: stock || undefined,
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Export PDF impossible.');
    } finally {
      setPdfBusy(false);
    }
  };

  return (
    <>
      <header className="vd-page-head">
        <div>
          <h1>Mes produits</h1>
          <p>
            Gérez votre catalogue : chaque publication est vérifiée par l’administrateur
            avant d’être visible par les clients.
          </p>
        </div>
        <div className="vd-page-head__actions">
          <button
            type="button"
            className="vd-btn-add"
            onClick={() => navigate('/vendeur/products/nouveau')}
          >
            <ArrowLeft size={15} aria-hidden="true" />
            Ajouter un produit
          </button>
          <button
            type="button"
            className="cp-btn cp-btn--secondary cp-btn--sm"
            disabled={pdfBusy}
            onClick={() => void exportPdf()}
          >
            <Download size={14} /> {pdfBusy ? 'Export…' : 'Exporter en PDF'}
          </button>
        </div>
      </header>

      {error ? <div className="cp-alert cp-alert--error">{error}</div> : null}

      <div className="ops-stat-badges ops-stat-badges--4 vd-stat-badges">
        <div className="cp-stat vd-stat">
          <span className="cp-stat__value">{stats.total}</span>
          <span className="cp-stat__label">Total des produits</span>
        </div>
        <div className="cp-stat vd-stat">
          <span className="cp-stat__value">{stats.published}</span>
          <span className="cp-stat__label">Produits publiés</span>
        </div>
        <div className="cp-stat vd-stat">
          <span className="cp-stat__value">{stats.pending}</span>
          <span className="cp-stat__label">En attente de validation</span>
        </div>
        <div className="cp-stat vd-stat">
          <span className="cp-stat__value">{stats.refused}</span>
          <span className="cp-stat__label">Refusés ou suspendus</span>
        </div>
      </div>

      <div className="ops-filters vd-filters">
        <div className="ops-filters__row vd-filters__search-row">
          <label className="cp-field ops-filter-search">
            <span>Nom ou référence</span>
            <div className="ops-search-line">
              <div className="cp-search">
                <Search size={15} />
                <input
                  className="cp-input"
                  value={query}
                  placeholder="Rechercher un produit…"
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') setSearchTerm(query.trim()); }}
                />
              </div>
              <button
                type="button"
                className="cp-btn cp-btn--primary cp-btn--sm vd-search-btn"
                onClick={() => setSearchTerm(query.trim())}
              >
                Rechercher
              </button>
              <button
                type="button"
                className="cp-btn cp-btn--secondary cp-btn--sm"
                onClick={resetFilters}
              >
                <RotateCcw size={13} /> Réinitialiser
              </button>
            </div>
          </label>
        </div>
        <div className="ops-filters__row vd-filters__selects">
          <label className="cp-field">
            <span>Catégorie</span>
            <select
              className="cp-select"
              value={categoryId}
              onChange={(e) => { setCategoryId(e.target.value); setSubCategoryId(''); }}
            >
              <option value="">Toutes les catégories</option>
              {sectors.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </label>
          <label className="cp-field">
            <span>Sous-catégorie</span>
            <select
              className="cp-select"
              value={subCategoryId}
              disabled={!selectedCategory}
              onChange={(e) => setSubCategoryId(e.target.value)}
            >
              <option value="">Toutes les sous-catégories</option>
              {(selectedCategory?.children ?? []).map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </label>
          <label className="cp-field">
            <span>Statut</span>
            <select className="cp-select" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">Tous les statuts</option>
              <option value="published">Publié</option>
              <option value="pending_review">En attente</option>
              <option value="draft">Brouillon</option>
              <option value="rejected">Refusé</option>
              <option value="archived">Suspendu</option>
            </select>
          </label>
          <label className="cp-field">
            <span>Disponibilité</span>
            <select className="cp-select" value={stock} onChange={(e) => setStock(e.target.value)}>
              <option value="">Tout le stock</option>
              <option value="available">En stock</option>
              <option value="low">Stock faible</option>
              <option value="out">Rupture de stock</option>
            </select>
          </label>
        </div>
      </div>

      {loading ? (
        <AgentSpinner label="Chargement de vos produits…" />
      ) : rows.length === 0 ? (
        <section className="cp-card">
          <div className="cp-card__body vd-empty">
            <ImageOff size={30} />
            <strong>Aucun produit pour le moment</strong>
            <p>Ajoutez votre premier produit pour le proposer aux clients.</p>
            <button type="button" className="vd-btn-add" onClick={() => navigate('/vendeur/products/nouveau')}>
              <ArrowLeft size={15} /> Ajouter un produit
            </button>
          </div>
        </section>
      ) : filtered.length === 0 ? (
        <section className="cp-card">
          <div className="cp-card__body vd-empty">
            <Search size={30} />
            <strong>Aucun produit ne correspond aux filtres</strong>
            <p>Modifiez votre recherche ou réinitialisez les filtres.</p>
            <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" onClick={resetFilters}>
              <RotateCcw size={13} /> Réinitialiser
            </button>
          </div>
        </section>
      ) : (
        <div className="cp-table-wrap vd-table-wrap">
          <table className="cp-table vd-table">
            <thead>
              <tr>
                <th>Produit</th>
                <th>Référence</th>
                <th>Catégorie / sous-catégorie</th>
                <th>Prix de vente</th>
                <th>Stock</th>
                <th>Ventes</th>
                <th>Publication</th>
                <th>Ajouté le</th>
                <th className="vd-table__actions-head">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((p) => {
                const meta = statusMeta(p.status);
                const state = stockState(p);
                return (
                  <tr key={p.publicId}>
                    <td data-label="Produit">
                      <div className="vd-product-cell">
                        <span className="vd-product-thumb">
                          <ProductImage src={p.imageUrl} alt={p.name} />
                        </span>
                        <span className="vd-product-cell__text">
                          <strong>{p.name}</strong>
                          {p.brand ? <small>{p.brand}</small> : null}
                        </span>
                      </div>
                    </td>
                    <td data-label="Référence" className="is-ref">{p.publicId}</td>
                    <td data-label="Catégorie">{categoryLabel(p)}</td>
                    <td data-label="Prix de vente">
                      {p.promoPriceFcfa != null ? (
                        <span className="vd-price">
                          <strong>{formatFcfa(p.promoPriceFcfa)}</strong>
                          <s>{formatFcfa(p.priceFcfa)}</s>
                        </span>
                      ) : (
                        <strong>{formatFcfa(p.priceFcfa)}</strong>
                      )}
                    </td>
                    <td data-label="Stock">
                      <span className="vd-stock">
                        <strong>{p.stockQuantity ?? 0}</strong>
                        <small className={`vd-stock--${state}`}>{STOCK_LABEL[state]}</small>
                      </span>
                    </td>
                    <td data-label="Ventes">{p.salesCount ?? 0}</td>
                    <td data-label="Publication">
                      <span className={`cp-badge cp-badge--${meta.tone}`}>{meta.label}</span>
                    </td>
                    <td data-label="Ajouté le" className="is-muted">
                      {p.createdAt ? new Date(p.createdAt).toLocaleDateString('fr-FR') : '—'}
                    </td>
                    <td data-label="Actions" className="vd-table__actions">
                      <div className="vd-actions">
                        <button
                          type="button"
                          className="vd-icon-btn"
                          title="Consulter"
                          aria-label={`Consulter ${p.name}`}
                          onClick={() => navigate(`/vendeur/products/${p.publicId}`)}
                        >
                          <Eye size={15} />
                        </button>
                        <button
                          type="button"
                          className="vd-icon-btn"
                          title="Modifier"
                          aria-label={`Modifier ${p.name}`}
                          onClick={() => navigate(`/vendeur/products/${p.publicId}/modifier`)}
                        >
                          <Pencil size={15} />
                        </button>
                        <button
                          type="button"
                          className="vd-icon-btn vd-icon-btn--danger"
                          title="Supprimer"
                          aria-label={`Supprimer ${p.name}`}
                          disabled={busy}
                          onClick={() => void remove(p)}
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
