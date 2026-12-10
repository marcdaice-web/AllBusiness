// Espace vendeur — fiche de consultation d'un produit (sous-rubrique dédiée).
import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft, CheckCircle2, Package, Pencil, Truck, Warehouse,
} from 'lucide-react';
import { ApiError } from '../../api/client';
import { productsApi, type ProductItem } from '../../api/endpoints';
import { formatDateTime, formatFcfa } from '../../common/format';
import { AgentSpinner } from '../agent-centre-appel/agent-ui';
import { ProductImage } from '../products/ProductImage';
import {
  categoryLabel, DELIVERY_LABEL, STOCK_LABEL, stockState, statusMeta,
} from './vendeur-product-ui';
import '../client-particulier/client-particulier.css';
import '../agent-centre-appel/agent-centre-appel.css';
import '../operations-manager/operations-manager.css';
import './vendeur.css';
import './vendeur-products.css';

export function VendeurProductDetail() {
  const { publicId } = useParams<{ publicId: string }>();
  const navigate = useNavigate();
  const [product, setProduct] = useState<ProductItem | null>(null);
  const [activeImage, setActiveImage] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const list = await productsApi.mine();
      const found = (Array.isArray(list) ? list : []).find((p) => p.publicId === publicId) ?? null;
      setProduct(found);
      if (!found) setError('Produit introuvable dans vos publications.');
      else {
        const gallery = Array.isArray(found.gallery) ? found.gallery.filter(Boolean) : [];
        const all = found.imageUrl && !gallery.includes(found.imageUrl)
          ? [found.imageUrl, ...gallery]
          : gallery;
        setActiveImage(found.imageUrl ?? all[0] ?? '');
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Produit indisponible.');
    } finally {
      setLoading(false);
    }
  }, [publicId]);

  useEffect(() => { void load(); }, [load]);

  if (loading) return <AgentSpinner label="Chargement du produit…" />;

  const gallery = product
    ? Array.from(new Set([
      ...(product.imageUrl ? [product.imageUrl] : []),
      ...(Array.isArray(product.gallery) ? product.gallery.filter(Boolean) : []),
    ]))
    : [];

  const meta = product ? statusMeta(product.status) : null;
  const state = product ? stockState(product) : 'out_of_stock';

  return (
    <>
      <header className="vd-page-head vd-form-head">
        <div>
          <button type="button" className="vd-back" onClick={() => navigate('/vendeur/products')}>
            <ArrowLeft size={15} /> Retour aux produits
          </button>
          <h1>{product?.name ?? 'Produit'}</h1>
          <p>
            Référence {product?.publicId ?? '—'}
            {product?.createdAt ? ` · ajouté le ${formatDateTime(product.createdAt)}` : ''}
          </p>
        </div>
        {product ? (
          <div className="vd-page-head__actions">
            {meta ? <span className={`cp-badge cp-badge--${meta.tone}`}>{meta.label}</span> : null}
            <button
              type="button"
              className="cp-btn cp-btn--primary cp-btn--sm"
              onClick={() => navigate(`/vendeur/products/${product.publicId}/modifier`)}
            >
              <Pencil size={14} /> Modifier
            </button>
          </div>
        ) : null}
      </header>

      {error ? <div className="cp-alert cp-alert--error">{error}</div> : null}

      {product ? (
        <div className="vd-detail">
          <section className="cp-card vd-detail__media">
            <div className="vd-detail__preview">
              {activeImage ? (
                <ProductImage src={activeImage} alt={product.name} />
              ) : (
                <div className="cp-empty"><Package size={30} />Aucune photo</div>
              )}
            </div>
            {gallery.length > 1 ? (
              <div className="vd-detail__thumbs">
                {gallery.map((url) => (
                  <button
                    key={url}
                    type="button"
                    className={`vd-detail__thumb${activeImage === url ? ' is-active' : ''}`}
                    onClick={() => setActiveImage(url)}
                  >
                    <ProductImage src={url} alt="Aperçu" />
                  </button>
                ))}
              </div>
            ) : null}
          </section>

          <section className="cp-card vd-detail__info">
            <div className="cp-card__head">
              <div>
                <h2>Informations du produit</h2>
                <p>{product.brand ? `Marque : ${product.brand}` : 'Marque non précisée'}</p>
              </div>
            </div>
            <div className="cp-card__body">
              <div className="vd-detail__price">
                {product.promoPriceFcfa != null ? (
                  <>
                    <strong>{formatFcfa(product.promoPriceFcfa)}</strong>
                    <s>{formatFcfa(product.priceFcfa)}</s>
                  </>
                ) : (
                  <strong>{formatFcfa(product.priceFcfa)}</strong>
                )}
              </div>

              <dl className="vd-detail__meta">
                <div><dt>Catégorie</dt><dd>{categoryLabel(product)}</dd></div>
                <div><dt>Référence</dt><dd>{product.publicId}</dd></div>
                <div><dt>Ventes réalisées</dt><dd>{product.salesCount ?? 0}</dd></div>
                <div>
                  <dt><Warehouse size={12} /> Stock</dt>
                  <dd>
                    {product.stockQuantity ?? 0} unité(s) · {STOCK_LABEL[state]}
                    <small>Seuil d’alerte : {product.lowStockThreshold ?? 5}</small>
                  </dd>
                </div>
                <div>
                  <dt><Truck size={12} /> Livraison</dt>
                  <dd>
                    {product.deliveryMode ? DELIVERY_LABEL[product.deliveryMode] ?? product.deliveryMode : 'Non précisée'}
                    {product.deliveryDetails ? <small>{product.deliveryDetails}</small> : null}
                  </dd>
                </div>
                <div>
                  <dt><CheckCircle2 size={12} /> Disponibilité</dt>
                  <dd>{state === 'out_of_stock' ? 'Indisponible' : 'Disponible à la vente'}</dd>
                </div>
              </dl>

              <div className="vd-detail__description">
                <h3>Description</h3>
                <p>{product.description || 'Aucune description.'}</p>
              </div>

              {product.reviewReason ? (
                <div className="vd-detail__review">
                  <strong>Retour de l’administrateur</strong>
                  <p>{product.reviewReason}</p>
                </div>
              ) : product.status === 'published' ? (
                <p className="cp-hint">
                  Publication validée{product.reviewedAt ? ` le ${formatDateTime(product.reviewedAt)}` : ''} — visible par les clients.
                </p>
              ) : null}
            </div>
          </section>
        </div>
      ) : null}
    </>
  );
}
