// Produits et services — vitrine des neuf produits de la page publique ALL BUSINESS.
// Les filtres et la recherche par image précèdent l'affichage ; « Explorer plus de
// produits » dévoile le reste du catalogue. Chaque produit propose « Détails » et
// « Contacter », ce dernier ouvrant un formulaire de commande dédié au vendeur.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ImagePlus,
  MapPin,
  PackageSearch,
  Phone,
  Search,
  ShoppingBag,
  Store,
  X,
} from 'lucide-react';
import { productsApi, requestsApi, supportApi, type ProductContact, type ProductItem } from '../../api/endpoints';
import { resolveApiUrl } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import {
  CAlert,
  CEmpty,
  CModal,
  CPageHead,
  CSpinner,
  errorMessage,
  formatFcfa,
} from './client-ui';
import {
  EXCLUDED_CATEGORY,
  OTHER_SECTOR,
  SHOWCASE_PRODUCTS,
  SHOWCASE_SECTORS,
  isPhotograph,
  realPhotoForProduct,
  type ShowcaseProduct,
} from './public-showcase';
import './client-particulier.css';

const FALLBACK_IMAGE = '/img/produits/placeholder.svg';

/**
 * Visuel affiché pour une annonce : la photo réelle si le vendeur en a fourni une,
 * sinon la photo réelle correspondante de la vitrine publique ALL BUSINESS.
 */
function productImage(product: ProductItem): string {
  const own = resolveApiUrl(product.imageUrl);
  if (isPhotograph(own)) return own as string;
  return realPhotoForProduct(product.name, product.categoryName) ?? own ?? FALLBACK_IMAGE;
}

type CatalogTarget =
  | { kind: 'showcase'; item: ShowcaseProduct }
  | { kind: 'live'; item: ProductItem };

function targetKey(target: CatalogTarget): string {
  return target.kind === 'showcase' ? target.item.id : target.item.publicId;
}

function targetName(target: CatalogTarget): string {
  return target.item.name;
}

function targetSeller(target: CatalogTarget): string {
  return target.kind === 'showcase' ? target.item.seller : target.item.seller?.name ?? 'Vendeur ALL BUSINESS';
}

function targetPrice(target: CatalogTarget): number {
  return target.kind === 'showcase'
    ? target.item.priceFcfa
    : target.item.promoPriceFcfa ?? target.item.priceFcfa;
}

function targetSector(target: CatalogTarget): string {
  return target.kind === 'showcase' ? target.item.sector : OTHER_SECTOR;
}

// Correspondance avec les six catégories de produits commercialisés : les
// libellés historiques de la vitrine sont ramenés sur la catégorie officielle.
const CATEGORY_ALIASES: Record<string, string> = {
  "Mode & accessoires": 'Mode et accessoires',
  'Mode & Couture': 'Mode et accessoires',
  'Beauté & soins': 'Beauté et soins',
  'Beauté & Coiffure': 'Beauté et soins',
  'Maison & table': 'Maison et électroménager',
  'Alimentation & Restauration': 'Alimentation et boissons',
  'Informatique et digitalisation': 'Électronique et informatique',
};

export function canonicalCategory(raw: string | null | undefined): string {
  const value = (raw ?? '').trim();
  if (!value) return 'Autres produits';
  return CATEGORY_ALIASES[value] ?? value;
}

function targetCategory(target: CatalogTarget): string {
  if (target.kind === 'showcase') return canonicalCategory(target.item.category);
  return canonicalCategory(target.item.parentCategoryName || target.item.categoryName);
}

function targetDescription(target: CatalogTarget): string {
  return target.kind === 'showcase'
    ? target.item.description
    : target.item.description || 'Annonce publiée par un vendeur de la plateforme ALL BUSINESS.';
}

function targetImage(target: CatalogTarget): string {
  return target.kind === 'showcase' ? target.item.image : productImage(target.item);
}

interface VisualMatch {
  key: string;
  distance: number;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('image'));
    img.src = src;
  });
}

async function averageColor(src: string): Promise<[number, number, number] | null> {
  try {
    const img = await loadImage(src);
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, 1, 1);
    const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
    return [r, g, b];
  } catch {
    return null;
  }
}

function colorDistance(a: [number, number, number], b: [number, number, number]): number {
  return Math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2);
}

const EMPTY_FILTERS = { q: '', sector: '', category: '' };

export function ClientProductsPage() {
  const { user } = useAuth();
  const [rows, setRows] = useState<ProductItem[]>([]);
  const [productCategories, setProductCategories] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [draft, setDraft] = useState(EMPTY_FILTERS);
  const [applied, setApplied] = useState(EMPTY_FILTERS);
  const [exploreOpen, setExploreOpen] = useState(false);
  const [detail, setDetail] = useState<CatalogTarget | null>(null);
  const [contact, setContact] = useState<ProductContact | null>(null);
  const [contactError, setContactError] = useState('');
  const [contactLoading, setContactLoading] = useState(false);
  const [orderTarget, setOrderTarget] = useState<CatalogTarget | null>(null);
  const [orderForm, setOrderForm] = useState({ quantity: '1', phone: '', preference: '' });
  const [orderBusy, setOrderBusy] = useState(false);
  const [orderError, setOrderError] = useState('');
  const [orderInfo, setOrderInfo] = useState('');
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [reviewBusy, setReviewBusy] = useState(false);
  const [reviewMsg, setReviewMsg] = useState('');
  const [reviewError, setReviewError] = useState('');
  const [visualPreview, setVisualPreview] = useState('');
  const [visualBusy, setVisualBusy] = useState(false);
  const [visualMatches, setVisualMatches] = useState<VisualMatch[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);

  // Catalogue complémentaire (« Explorer plus de produits ») : publications approuvées.
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await productsApi.listLive();
      setRows(
        (Array.isArray(data) ? data : []).filter(
          (p) => !EXCLUDED_CATEGORY.test(`${p.categoryName ?? ''} ${p.name}`),
        ),
      );
      setError('');
    } catch (err) {
      setError(errorMessage(err, 'Les produits et services sont momentanément indisponibles.'));
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    void productsApi
      .categories()
      .then((tree) => setProductCategories(tree.filter((node) => node.status !== 'inactive').map((node) => node.name)))
      .catch(() => setProductCategories([]));
  }, []);

  const liveTargets = useMemo<CatalogTarget[]>(() => rows.map((item) => ({ kind: 'live', item })), [rows]);
  const showcaseTargets = useMemo<CatalogTarget[]>(
    () => SHOWCASE_PRODUCTS.map((item) => ({ kind: 'showcase', item })),
    [],
  );

  const matches = useCallback((target: CatalogTarget) => {
    const q = applied.q.trim().toLowerCase();
    if (applied.sector && targetSector(target) !== applied.sector) return false;
    if (applied.category && targetCategory(target) !== applied.category) return false;
    if (q) {
      const haystack = `${targetName(target)} ${targetCategory(target)} ${targetDescription(target)} ${targetSeller(target)}`.toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  }, [applied]);

  const visibleShowcase = useMemo(() => showcaseTargets.filter(matches), [showcaseTargets, matches]);
  const visibleLive = useMemo(() => liveTargets.filter(matches), [liveTargets, matches]);

  // Les filtres proposent les six catégories de produits officielles, chargées
  // depuis l'API (la vitrine statique est ramenée sur ces mêmes libellés).
  const categoryOptions = useMemo(() => {
    if (productCategories.length > 0) return productCategories;
    return Array.from(new Set(SHOWCASE_PRODUCTS.map((p) => canonicalCategory(p.category)))).sort((a, b) =>
      a.localeCompare(b),
    );
  }, [productCategories]);

  const sectorOptions = useMemo(() => {
    const set = new Set(SHOWCASE_SECTORS);
    if (liveTargets.length > 0) set.add(OTHER_SECTOR);
    return Array.from(set);
  }, [liveTargets.length]);

  const visualTargets = useMemo(() => {
    if (visualMatches.length === 0) return [] as CatalogTarget[];
    const all = [...showcaseTargets, ...liveTargets];
    const byKey = new Map(all.map((t) => [targetKey(t), t]));
    return visualMatches
      .map((m) => byKey.get(m.key))
      .filter((t): t is CatalogTarget => Boolean(t));
  }, [visualMatches, showcaseTargets, liveTargets]);

  const search = () => {
    setVisualMatches([]);
    setVisualPreview('');
    if (fileRef.current) fileRef.current.value = '';
    setApplied({ ...draft });
  };

  const reset = () => {
    setDraft(EMPTY_FILTERS);
    setApplied(EMPTY_FILTERS);
    setVisualMatches([]);
    setVisualPreview('');
    if (fileRef.current) fileRef.current.value = '';
  };

  const openDetails = async (target: CatalogTarget) => {
    setDetail(target);
    setContact(null);
    setContactError('');
    if (target.kind !== 'live') return;
    setContactLoading(true);
    try {
      setContact(await productsApi.contact(target.item.publicId));
    } catch (err) {
      setContactError(errorMessage(err, 'Coordonnées du vendeur indisponibles.'));
    } finally {
      setContactLoading(false);
    }
  };

  const openOrder = (target: CatalogTarget) => {
    setOrderTarget(target);
    setOrderError('');
    setOrderForm({ quantity: '1', phone: user?.phone ?? '', preference: '' });
  };

  /** Téléphone normalisé au format attendu par l'API (chiffres, indicatif +). */
  const normalizedPhone = (raw: string): string => {
    const cleaned = raw.replace(/[^0-9+]/g, '').replace(/(?!^)\+/g, '');
    return /^\+?[0-9]{8,15}$/.test(cleaned) ? cleaned : '';
  };

  /**
   * Crée le dossier de commande (traité par l'agent), puis la conversation
   * partagée avec le vendeur et l'agent en charge. Le client reste sur la page.
   */
  const submitOrder = async () => {
    if (!orderTarget) return;
    const phone = normalizedPhone(orderForm.phone);
    if (!phone) {
      setOrderError('Indiquez un numéro de téléphone valide (8 à 15 chiffres).');
      return;
    }
    const quantity = Math.max(1, Math.min(999, Math.floor(Number(orderForm.quantity) || 1)));
    const price = targetPrice(orderTarget);
    const total = price * quantity;
    const seller = targetSeller(orderTarget);
    const preference = orderForm.preference.trim();
    const details = [
      `Produit : ${targetName(orderTarget)}`,
      `Vendeur : ${seller}`,
      `Quantité : ${quantity}`,
      `Prix unitaire : ${formatFcfa(price)}`,
      `Montant estimé : ${formatFcfa(total)}`,
      `Téléphone : ${phone}`,
      preference ? `Préférence : ${preference}` : '',
    ].filter(Boolean).join('\n');

    setOrderBusy(true);
    setOrderError('');
    try {
      if (orderTarget.kind === 'live') {
        const created = await productsApi.createOrder(orderTarget.item.publicId, {
          quantity,
          phone,
          preference: preference || undefined,
        });
        setOrderTarget(null);
        setOrderInfo(
          `Commande ${created.publicId} transmise au vendeur ${seller}. Montant total : ${formatFcfa(created.totalAmountFcfa)}.`,
        );
        void load();
      } else {
        const created = await requestsApi.create({
          title: `Commande produit — ${targetName(orderTarget)}`.slice(0, 160),
          description: `Demande de commande adressée au vendeur ${seller}.\n${details}`,
          location: 'À confirmer avec le vendeur',
          contactPhone: phone,
          constraintsText: details.slice(0, 1000),
        });
        setOrderTarget(null);
        setOrderInfo(`Commande ${created.reference || created.publicId} enregistrée.`);
        void load();
      }
    } catch (err) {
      setOrderError(errorMessage(err, "La commande n'a pas pu être transmise."));
    } finally {
      setOrderBusy(false);
    }
  };

  const submitReview = async (target: CatalogTarget) => {
    if (target.kind !== 'live') return;
    setReviewBusy(true);
    setReviewError('');
    setReviewMsg('');
    try {
      await productsApi.createReview(target.item.publicId, { rating: reviewRating, comment: reviewComment.trim() || undefined });
      setReviewMsg('Merci ! Votre avis a été publié.');
      setReviewComment('');
      void load();
    } catch (err) {
      setReviewError(errorMessage(err, "L'avis n'a pas pu être publié."));
    } finally {
      setReviewBusy(false);
    }
  };

  const visualSearch = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    setVisualBusy(true);
    const preview = URL.createObjectURL(file);
    setVisualPreview(preview);
    try {
      const target = await averageColor(preview);
      if (!target) {
        setError("Impossible d'analyser cette image. Essayez une photo JPEG ou PNG.");
        return;
      }
      const candidates = [...showcaseTargets, ...liveTargets];
      const found: VisualMatch[] = [];
      for (const candidate of candidates) {
        const color = await averageColor(targetImage(candidate));
        if (!color) continue;
        found.push({ key: targetKey(candidate), distance: colorDistance(target, color) });
      }
      found.sort((a, b) => a.distance - b.distance);
      setVisualMatches(found.slice(0, 9));
    } finally {
      setVisualBusy(false);
    }
  };

  const detailContact = detail?.kind === 'live' && contact?.publicId === detail.item.seller?.publicId ? contact : null;

  const renderCard = (target: CatalogTarget) => {
    const oldPrice = target.kind === 'showcase' ? target.item.oldPriceFcfa : null;
    return (
      <article key={targetKey(target)} className="cp-product-card cp-showcase__item">
        <div className="cp-product-card__media">
          <img src={targetImage(target)} alt={targetName(target)} loading="lazy" />
          {target.kind === 'live' && target.item.promoPriceFcfa != null ? <span className="cp-product-card__promo">PROMO</span> : null}
          {oldPrice != null ? <span className="cp-product-card__promo">PROMO</span> : null}
        </div>
        <div className="cp-product-card__body">
          <span className="cp-product-card__cat">{targetCategory(target)}</span>
          <h3 className="cp-product-card__name">{targetName(target)}</h3>
          <div className="cp-price">
            <strong>{formatFcfa(targetPrice(target))}</strong>
            {oldPrice != null ? <s>{formatFcfa(oldPrice)}</s> : null}
            {target.kind === 'live' && target.item.promoPriceFcfa != null ? <s>{formatFcfa(target.item.priceFcfa)}</s> : null}
          </div>
          <div className="cp-product-card__seller">
            <Store size={13} /> <b>{targetSeller(target)}</b>
            {target.kind === 'live' ? (
              <span>· <MapPin size={11} style={{ verticalAlign: '-1px' }} /> {[target.item.seller?.city, target.item.seller?.zone].filter(Boolean).join(' · ') || 'Localisation à confirmer'}</span>
            ) : null}
          </div>
          {target.kind === 'live' && (target.item.reviewCount ?? 0) > 0 ? (
            <div className="cp-hint" style={{ marginTop: 4 }}>
              {'★'.repeat(Math.round(target.item.averageRating ?? 0))}{'☆'.repeat(5 - Math.round(target.item.averageRating ?? 0))} {target.item.averageRating?.toFixed(1)} ({target.item.reviewCount})
            </div>
          ) : null}
          <div className="cp-product-card__actions">
            <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" onClick={() => void openDetails(target)}>Détails</button>
            <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" onClick={() => openOrder(target)}>Contacter</button>
          </div>
        </div>
      </article>
    );
  };

  return (
    <>
      <CPageHead
        eyebrow="Vitrine des vendeurs"
        title="Produits et services"
        subtitle="Filtrez, recherchez par photo puis contactez directement le vendeur : votre commande est suivie par l'agent ALL BUSINESS en charge du dossier."
      />

      {/* 1. Filtres — Nom ou catégorie, Rechercher, Secteur, Catégorie, Réinitialiser */}
      <section className="cp-toolbar" aria-label="Recherche de produits">
        <label className="cp-field cp-field--wide">
          <span>Nom ou catégorie du produit</span>
          <input
            className="cp-input"
            value={draft.q}
            onChange={(e) => setDraft({ ...draft, q: e.target.value })}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); search(); } }}
            placeholder="Ex. : baskets, montre, céramique…"
          />
        </label>
        <div className="cp-toolbar__actions">
          <button type="button" className="cp-btn cp-btn--primary cp-toolbar__reset" onClick={search}>
            <Search size={15} /> Rechercher
          </button>
        </div>
        <label className="cp-field">
          <span>Secteur</span>
          <select className="cp-select" value={draft.sector} onChange={(e) => setDraft({ ...draft, sector: e.target.value })}>
            <option value="">Tous les secteurs</option>
            {sectorOptions.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </label>
        <label className="cp-field">
          <span>Catégorie</span>
          <select className="cp-select" value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value })}>
            <option value="">Toutes les catégories</option>
            {categoryOptions.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
        <div className="cp-toolbar__actions">
          <button type="button" className="cp-btn cp-btn--secondary cp-toolbar__reset" onClick={reset}>
            <X size={15} /> Réinitialiser
          </button>
        </div>
      </section>

      {/* 2. Recherche par image */}
      <section className="cp-card cp-image-search" aria-label="Recherche par image">
        <div className="cp-card__body cp-image-search__body">
          <span className="cp-quick__icon cp-image-search__icon"><ImagePlus size={19} /></span>
          <div className="cp-image-search__text">
            <strong>Rechercher par image</strong>
            <p className="cp-hint">
              Importez une photo depuis votre appareil : les produits visuellement proches (teintes dominantes)
              sont classés en premier. Formats acceptés : PNG, JPEG et WebP.
            </p>
          </div>
          {visualPreview ? (
            <img src={visualPreview} alt="Aperçu de la recherche" className="cp-image-search__preview" />
          ) : null}
          <input
            ref={fileRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            style={{ display: 'none' }}
            onChange={(e) => void visualSearch(e.target.files?.[0])}
          />
          <button type="button" className="cp-btn cp-btn--secondary" disabled={visualBusy} onClick={() => fileRef.current?.click()}>
            <ImagePlus size={15} /> {visualBusy ? 'Analyse…' : 'Importer une photo'}
          </button>
          {visualMatches.length > 0 ? (
            <button
              type="button"
              className="cp-btn cp-btn--ghost cp-btn--sm"
              onClick={() => { setVisualMatches([]); setVisualPreview(''); if (fileRef.current) fileRef.current.value = ''; }}
            >
              Effacer
            </button>
          ) : null}
        </div>
      </section>

      {error ? <CAlert kind="error">{error}</CAlert> : null}
      {orderInfo ? <CAlert kind="success">{orderInfo}</CAlert> : null}
      {visualBusy ? <CSpinner label="Analyse de la photo…" /> : null}
      {!visualBusy && visualMatches.length > 0 ? (
        <CAlert kind="info">
          Recherche par image appliquée : {visualMatches.length} produit(s) les plus proches de votre photo.
        </CAlert>
      ) : null}

      {/* 3. Les neuf produits de la page publique (ou résultats par image) */}
      {visualMatches.length > 0 ? (
        <section aria-label="Résultats de la recherche par image">
          <div className="cp-between cp-section-title">
            <h2>Résultats par image</h2>
            <span className="cp-hint">{visualTargets.length} produit(s)</span>
          </div>
          {visualTargets.length === 0 ? (
            <CEmpty icon={PackageSearch}>Aucun produit ne correspond à cette photo.</CEmpty>
          ) : (
            <div className="cp-product-grid">{visualTargets.map(renderCard)}</div>
          )}
        </section>
      ) : (
        <section aria-label="Produits de la vitrine ALL BUSINESS">
          <div className="cp-between cp-section-title">
            <h2>Produits de la vitrine ALL BUSINESS</h2>
            <span className="cp-hint">{visibleShowcase.length} produit{visibleShowcase.length > 1 ? 's' : ''} affiché{visibleShowcase.length > 1 ? 's' : ''}</span>
          </div>
          {visibleShowcase.length === 0 ? (
            <CEmpty icon={PackageSearch}>Aucun produit ne correspond à ces filtres.</CEmpty>
          ) : (
            <div className="cp-product-grid">{visibleShowcase.map(renderCard)}</div>
          )}
        </section>
      )}

      {/* 4. Explorer plus de produits */}
      <div className="cp-explore">
        <button
          type="button"
          className="cp-btn cp-btn--secondary"
          onClick={() => setExploreOpen((v) => !v)}
          aria-expanded={exploreOpen}
        >
          <ShoppingBag size={15} /> {exploreOpen ? 'Réduire le catalogue' : 'Explorer plus de produits'}
        </button>
      </div>

      {exploreOpen ? (
        <section aria-label="Autres produits et services">
          <div className="cp-between cp-section-title">
            <h2>Plus de produits et services</h2>
            <span className="cp-hint">{visibleLive.length} annonce{visibleLive.length > 1 ? 's' : ''} publiée{visibleLive.length > 1 ? 's' : ''}</span>
          </div>
          {loading ? <CSpinner label="Chargement du catalogue…" /> : null}
          {!loading && visibleLive.length === 0 ? (
            <CEmpty icon={PackageSearch}>Aucune autre annonce ne correspond à ces filtres.</CEmpty>
          ) : null}
          {!loading && visibleLive.length > 0 ? (
            <div className="cp-product-grid">{visibleLive.map(renderCard)}</div>
          ) : null}
        </section>
      ) : null}

      {/* Détails produit */}
      <CModal
        open={detail != null}
        title={detail ? targetName(detail) : 'Produit'}
        subtitle={detail ? `${targetCategory(detail)} · ${targetSeller(detail)}` : undefined}
        size="lg"
        onClose={() => setDetail(null)}
        footer={detail ? (
          <>
            <button type="button" className="cp-btn cp-btn--secondary" onClick={() => setDetail(null)}>Fermer</button>
            <button
              type="button"
              className="cp-btn cp-btn--primary"
              onClick={() => { const target = detail; setDetail(null); openOrder(target); }}
            >
              <ShoppingBag size={15} /> Contacter
            </button>
          </>
        ) : undefined}
      >
        {detail ? (
          <div className="cp-detail-grid">
            <div>
              <div className="cp-detail-media">
                <img src={targetImage(detail)} alt={targetName(detail)} />
              </div>
              <div className="cp-price" style={{ marginTop: 14 }}>
                <strong style={{ fontSize: 22 }}>{formatFcfa(targetPrice(detail))}</strong>
                {detail.kind === 'showcase' && detail.item.oldPriceFcfa != null ? <s>{formatFcfa(detail.item.oldPriceFcfa)}</s> : null}
                {detail.kind === 'live' && detail.item.promoPriceFcfa != null ? <s>{formatFcfa(detail.item.priceFcfa)}</s> : null}
              </div>
              <p style={{ fontSize: 13.4, color: 'var(--cp-ink-soft)', marginTop: 10 }}>{targetDescription(detail)}</p>
              <div className="cp-form-section">
                <h3>Caractéristiques</h3>
                <div className="cp-kv"><span>Catégorie</span><strong>{targetCategory(detail)}</strong></div>
                <div className="cp-kv"><span>Vendeur</span><strong>{targetSeller(detail)}</strong></div>
                {detail.kind === 'live' ? (
                  <>
                    <div className="cp-kv"><span>Référence</span><strong>{detail.item.publicId}</strong></div>
                    <div className="cp-kv">
                      <span>Origine du bien</span>
                      <strong>{detail.item.ownership === 'personal' ? 'Personnel' : detail.item.ownership === 'shop' ? 'Boutique' : 'Autre bien autorisé'}</strong>
                    </div>
                  </>
                ) : (
                  <div className="cp-kv"><span>Secteur</span><strong>{detail.item.sector}</strong></div>
                )}
              </div>
            </div>
            <div>
              <div className="cp-card" style={{ padding: 15 }}>
                <div className="cp-profile-head">
                  <span className="cp-provider-avatar" style={{ width: 44, height: 44, borderRadius: 13 }}><Store size={19} /></span>
                  <div>
                    <div style={{ fontWeight: 720, fontSize: 14.5 }}>{targetSeller(detail)}</div>
                    <div className="cp-hint">Vendeur sur la plateforme</div>
                  </div>
                </div>
                {detail.kind === 'live' ? (
                  <div className="cp-kv">
                    <span>Localisation</span>
                    <strong>{[detail.item.seller?.city, detail.item.seller?.zone].filter(Boolean).join(' · ') || 'À confirmer'}</strong>
                  </div>
                ) : null}
                {contactLoading ? <p className="cp-hint" style={{ marginTop: 10 }}>Chargement des coordonnées…</p> : null}
                {contactError ? <p className="cp-error-text" style={{ marginTop: 10 }}>{contactError}</p> : null}
                {detailContact ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 7, marginTop: 10 }}>
                    {detailContact.phone ? <a className="cp-btn cp-btn--secondary cp-btn--sm" href={`tel:${detailContact.phone}`}><Phone size={14} /> {detailContact.phone}</a> : null}
                    {detailContact.whatsapp ? <a className="cp-btn cp-btn--secondary cp-btn--sm" href={`https://wa.me/${detailContact.whatsapp.replace(/[^0-9]/g, '')}`} target="_blank" rel="noreferrer">WhatsApp</a> : null}
                    {detailContact.email ? <a className="cp-btn cp-btn--secondary cp-btn--sm" href={`mailto:${detailContact.email}`}>{detailContact.email}</a> : null}
                  </div>
                ) : null}
                <p className="cp-hint" style={{ marginTop: 12 }}>
                  Le bouton « Contacter » ouvre le formulaire de commande : la demande est transmise au vendeur et
                  suivie par l'agent ALL BUSINESS responsable du dossier.
                </p>
                <button type="button" className="cp-btn cp-btn--primary cp-btn--sm" style={{ marginTop: 10 }} onClick={() => { const target = detail; setDetail(null); openOrder(target); }}>
                  <ShoppingBag size={14} /> Contacter
                </button>
              </div>
            </div>
          </div>
        ) : null}
        {detail?.kind === 'live' && user ? (
            <div className="cp-card" style={{ padding: 15, marginTop: 14 }}>
              <h3 style={{ margin: '0 0 8px' }}>Laisser un avis</h3>
              {detail.item.reviewCount ? (
                <p className="cp-hint" style={{ margin: '0 0 8px' }}>
                  Note moyenne : {detail.item.averageRating?.toFixed(1)} / 5 ({detail.item.reviewCount} avis)
                </p>
              ) : null}
              {reviewMsg ? <CAlert kind="success">{reviewMsg}</CAlert> : null}
              {reviewError ? <CAlert kind="error">{reviewError}</CAlert> : null}
              <div style={{ display: 'flex', gap: 6, margin: '8px 0' }}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    className="cp-btn cp-btn--ghost cp-btn--sm"
                    onClick={() => setReviewRating(n)}
                    style={{ color: n <= reviewRating ? '#f5a623' : 'inherit' }}
                  >
                    ★
                  </button>
                ))}
              </div>
              <textarea
                className="cp-textarea"
                rows={3}
                value={reviewComment}
                onChange={(e) => setReviewComment(e.target.value)}
                placeholder="Votre commentaire (optionnel)"
              />
              <button
                type="button"
                className="cp-btn cp-btn--primary cp-btn--sm"
                style={{ marginTop: 8 }}
                disabled={reviewBusy}
                onClick={() => void submitReview(detail)}
              >
                {reviewBusy ? 'Envoi…' : 'Publier l\'avis'}
              </button>
              <p className="cp-hint" style={{ marginTop: 8 }}>
                Un avis ne peut être publié qu'après un achat réel et une commande terminée.
              </p>
            </div>
          ) : null}
      </CModal>

      {/* Formulaire de commande auprès du vendeur */}
      <CModal
        open={orderTarget != null}
        title="Commande auprès du vendeur"
        subtitle={orderTarget ? `${targetName(orderTarget)} · ${targetSeller(orderTarget)}` : undefined}
        onClose={() => { if (!orderBusy) setOrderTarget(null); }}
        footer={<>
          <button type="button" className="cp-btn cp-btn--secondary" disabled={orderBusy} onClick={() => setOrderTarget(null)}>Annuler</button>
          <button type="button" className="cp-btn cp-btn--primary" disabled={orderBusy} onClick={() => void submitOrder()}>
            {orderBusy ? 'Envoi…' : 'Commander'}
          </button>
        </>}
      >
        {orderTarget ? (
          <>
            {orderError ? <CAlert kind="error">{orderError}</CAlert> : null}
            <div className="cp-form-section">
              <h3>Produit commandé</h3>
              <div className="cp-kv"><span>Produit</span><strong>{targetName(orderTarget)}</strong></div>
              <div className="cp-kv"><span>Vendeur</span><strong>{targetSeller(orderTarget)}</strong></div>
              <div className="cp-kv"><span>Prix unitaire</span><strong>{formatFcfa(targetPrice(orderTarget))}</strong></div>
              <div className="cp-kv">
                <span>Montant estimé</span>
                <strong>{formatFcfa(targetPrice(orderTarget) * Math.max(1, Math.min(999, Math.floor(Number(orderForm.quantity) || 1))))}</strong>
              </div>
            </div>
            <div className="cp-form-section">
              <h3>Votre commande</h3>
              <div className="cp-form-grid">
                <label className="cp-field">
                  <span>Quantité *</span>
                  <input
                    type="number"
                    min={1}
                    max={999}
                    className="cp-input"
                    value={orderForm.quantity}
                    onChange={(e) => setOrderForm({ ...orderForm, quantity: e.target.value })}
                  />
                </label>
                <label className="cp-field">
                  <span>Téléphone de contact *</span>
                  <input
                    className="cp-input"
                    value={orderForm.phone}
                    onChange={(e) => setOrderForm({ ...orderForm, phone: e.target.value })}
                    placeholder="+242 06 000 00 00"
                  />
                </label>
              </div>
              <label className="cp-field">
                <span>Taille, coloris ou modèle souhaité</span>
                <textarea
                  className="cp-textarea"
                  rows={2}
                  value={orderForm.preference}
                  onChange={(e) => setOrderForm({ ...orderForm, preference: e.target.value })}
                  placeholder="Ex. : pointure 42, coloris blanc"
                />
              </label>
            </div>
            <CAlert kind="info">
              Votre commande est enregistrée comme dossier et transmise par message au vendeur ainsi qu'à l'agent
              ALL BUSINESS en charge du suivi. Vous serez recontacté pour la confirmation.
            </CAlert>
          </>
        ) : null}
      </CModal>
    </>
  );
}
