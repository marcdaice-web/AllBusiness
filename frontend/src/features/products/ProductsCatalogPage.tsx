// Catalogue des publications produits (5.1 -- profil Vendeur).
// Tout compte connecté -- dont le CLIENT -- y voit les articles publiés par les
// vendeurs (visuel, nom, description, prix) et peut chercher un article.
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '../../api/client';
import { productsApi, type ProductContact, type ProductItem } from '../../api/endpoints';
import { formatFcfa } from '../../common/format';
import { Alert, Button, Empty, Modal, PageHeader, Spinner } from '../../components/ui';
import { ExportActions } from '../../components/ui/ExportActions';
import { ProductImage } from './ProductImage';
import './products.css';

const REFRESH_MS = 10_000;

export function ProductsCatalogPage() {
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<ProductItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [contact, setContact] = useState<ProductContact | null>(null);
  const [contactError, setContactError] = useState('');
  const [detailProduct, setDetailProduct] = useState<ProductItem | null>(null);

  // La recherche courante est lue dans une ref : le rafraîchissement automatique
  // conserve ainsi le filtre au lieu de le remplacer par la liste complète.
  const queryRef = useRef('');
  queryRef.current = q;

  /** Charge le catalogue ; `background` évite le clignotement lors du rafraîchissement. */
  const load = useCallback(async (background = false) => {
    if (!background) setLoading(true);
    try {
      const res = await productsApi.list(queryRef.current.trim() || undefined);
      setRows(Array.isArray(res) ? res : []);
      setError('');
    } catch (err: unknown) {
      // En arrière-plan, la liste déjà affichée est conservée.
      if (!background) {
        setError(err instanceof ApiError ? err.message : 'Catalogue indisponible.');
      }
    } finally {
      if (!background) setLoading(false);
    }
  }, []);

  // Chargement initial + recherche (léger différé pour éviter un appel par touche).
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load();
    }, 280);
    return () => window.clearTimeout(timer);
  }, [q, load]);

  // Temps réel : les nouvelles publications et leurs visuels apparaissent sans
  // actualisation manuelle (rafraîchissement silencieux toutes les 10 s).
  useEffect(() => {
    const timer = window.setInterval(() => {
      void load(true);
    }, REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [load]);

  const openContact = async (publicId: string) => {
    if (!publicId) return;
    setContactError('');
    try {
      setContact(await productsApi.contact(publicId));
    } catch (err) {
      setContactError(
        err instanceof Error ? err.message : 'Coordonnées du vendeur indisponibles.',
      );
    }
  };

  const showContactFor = (publicId?: string) =>
    contact != null && publicId != null && contact.publicId === publicId;

  return (
    <>
      <PageHeader
        title="Produits & services"
        subtitle="Les articles publiés par les vendeurs de la plateforme, avec leur prix en FCFA."
      />

      <div className="product-toolbar">
        <label className="field product-toolbar__search">
          <span>Rechercher un produit</span>
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Ex. : ciment, vaisselle, tissu..."
          />
        </label>
        <Button
          type="button"
          variant="secondary"
          className="product-toolbar__refresh"
          onClick={() => void load()}
          disabled={loading}
        >
          ↻ Actualiser
        </Button>
      </div>

      <ExportActions resource="sales" label="Exporter les ventes" />

      {error ? <Alert kind="error">{error}</Alert> : null}
      {contactError ? <Alert kind="error">{contactError}</Alert> : null}

      {loading ? (
        <Spinner label="Chargement des produits..." />
      ) : rows.length === 0 ? (
        <Empty>
          {q.trim()
            ? `Aucun produit ne correspond à ${q.trim()}.`
            : 'Aucun produit publié pour le moment — revenez vite, les vendeurs publient leurs articles ici.'}
        </Empty>
      ) : (
        <div className="product-grid">
          {rows.map((p) => (
            <article key={p.publicId} className="product-card">
              <ProductImage
                src={p.imageUrl}
                alt={p.name}
                className="product-card__image"
              />
              <div className="product-card__head">
                <span className="product-card__prices">
                  {p.promoPriceFcfa != null ? (
                    <>
                      <s className="product-card__price-old">{formatFcfa(p.priceFcfa)}</s>
                      <span className="product-card__price">{formatFcfa(p.promoPriceFcfa)}</span>
                    </>
                  ) : (
                    <span className="product-card__price">{formatFcfa(p.priceFcfa)}</span>
                  )}
                </span>
              </div>
              <h3 className="product-card__name">{p.name}</h3>
              <p className="product-card__desc">{p.description}</p>
              <span className="product-card__seller">
                {p.categoryName ? `${p.categoryName} · ` : ''}
                {p.seller?.name ?? 'Vendeur ALL BUSINESS'}
              </span>
              {showContactFor(p.seller?.publicId) && contact ? (
                <div className="product-card__contact">
                  {contact.email ? <a href={`mailto:${contact.email}`}>{contact.email}</a> : null}
                  {contact.phone ? <a href={`tel:${contact.phone}`}> · {contact.phone}</a> : null}
                  {contact.whatsapp ? (
                    <a href={`https://wa.me/${contact.whatsapp}`}> · WhatsApp</a>
                  ) : null}
                </div>
              ) : null}
              <div className="product-card__actions">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => void openContact(p.seller?.publicId ?? '')}
                >
                  Contacter le vendeur
                </Button>
                <Button type="button" variant="primary" onClick={() => setDetailProduct(p)}>
                  Détails
                </Button>
              </div>
            </article>
          ))}
        </div>
      )}

      <Modal
        open={detailProduct != null}
        title={detailProduct ? `Détails : ${detailProduct.name}` : 'Détails du produit'}
        onClose={() => setDetailProduct(null)}
      >
        {detailProduct ? (
          <div className="product-detail">
            <ProductImage
              src={detailProduct.imageUrl}
              alt={detailProduct.name}
              className="product-detail__image"
            />
            <h3>{detailProduct.name}</h3>
            <p>{detailProduct.description}</p>
            {detailProduct.categoryName || detailProduct.seller?.name ? (
              <p className="product-detail__meta">
                {[detailProduct.categoryName, detailProduct.seller?.name]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            ) : null}
            <div className="product-detail__prices">
              {detailProduct.promoPriceFcfa != null ? (
                <>
                  <s>{formatFcfa(detailProduct.priceFcfa)}</s>
                  <strong>{formatFcfa(detailProduct.promoPriceFcfa)}</strong>
                </>
              ) : (
                <strong>{formatFcfa(detailProduct.priceFcfa)}</strong>
              )}
            </div>
          </div>
        ) : null}
      </Modal>
    </>
  );
}
