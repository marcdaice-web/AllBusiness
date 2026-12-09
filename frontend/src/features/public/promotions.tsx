// Espace Promotion de la vitrine publique — affiches des annonces vendeurs.
// L'accueil présente quatre affiches de démonstration (images 1, 2, 4 et 5 du
// dossier « Images_projet ») dans la disposition des secteurs d'activité ; la
// page « Toutes les annonces » liste l'intégralité des annonces publiées. Le
// module est partagé par les deux interfaces.
import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { resolveApiUrl } from '../../api/client';
import { productsApi, type ProductItem } from '../../api/endpoints';
import { formatFcfa } from '../../common/format';

/* Filtres demandés : les trois familles d'annonces du prototype. « Tous » sert
   uniquement de valeur interne (aucun filtre actif) et n'est plus proposé dans
   la vitrine de l'accueil. */
export const PROMO_FILTERS = ['Tous', 'Électronique', 'Maison', 'Équipement'] as const;
export type PromoFilter = (typeof PROMO_FILTERS)[number];

/** Filtres affichés sur l'accueil : « Tous » est retiré. */
export const SHOWCASE_FILTERS = ['Électronique', 'Maison', 'Équipement'] as const;

function normalize(value: string): string {
  return value.toLocaleLowerCase('fr').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

/* Les catégories du catalogue ne portent pas exactement les libellés du
   prototype : chaque annonce est donc rattachée à la famille correspondante
   d'après sa catégorie, puis son intitulé à défaut. */
const BUCKET_RULES: { label: Exclude<PromoFilter, 'Tous'>; pattern: RegExp }[] = [
  {
    label: 'Électronique',
    pattern:
      /electronique|informatique|numerique|telephone|smartphone|ordinateur|portable|tablette|televiseur|ecran|audio|casque|enceinte|console|composant|reseau|cable|chargeur|batterie/,
  },
  {
    label: 'Maison',
    pattern:
      /maison|electromenager|meuble|mobilier|fauteuil|chaise|table|cuisine|ustensile|casserole|cuillere|assiette|verre|vaisselle|literie|matelas|deco|rangement|jardin|nettoyage/,
  },
  {
    label: 'Équipement',
    pattern:
      /equipement|outillage|outil|perceuse|visseuse|materiel|machine|industriel|chantier|securite|groupe electrogene/,
  },
];

export function promoBucket(product: ProductItem): Exclude<PromoFilter, 'Tous'> | null {
  const haystack = normalize(
    [product.categoryName, product.parentCategoryName, product.name].filter(Boolean).join(' '),
  );
  return BUCKET_RULES.find((rule) => rule.pattern.test(haystack))?.label ?? null;
}

export function filterPromotions(products: ProductItem[], query: string, filter: PromoFilter): ProductItem[] {
  const needle = normalize(query.trim());
  return products.filter((product) => {
    if (filter !== 'Tous' && promoBucket(product) !== filter) return false;
    if (!needle) return true;
    return normalize(
      [
        product.name,
        product.brand ?? '',
        product.description,
        product.categoryName ?? '',
        product.parentCategoryName ?? '',
        product.seller?.name ?? '',
        product.seller?.city ?? '',
      ].join(' '),
    ).includes(needle);
  });
}

/* Les quatre affiches de démonstration retenues pour la vitrine de l'accueil
   (images 1, 2, 4 et 5 : l'image 3 n'est pas utilisée). */
export interface PromoShowcaseTile {
  id: string;
  image: string;
  title: string;
  subtitle: string;
  family: Exclude<PromoFilter, 'Tous'>;
}

export const PROMO_SHOWCASE: PromoShowcaseTile[] = [
  {
    id: 'soins-parfums',
    image: '/img/promotion/annonce-soins.jpg',
    title: 'Soins et parfums',
    subtitle: 'Beauté, hygiène et parfums',
    family: 'Maison',
  },
  {
    id: 'mode-elegance',
    image: '/img/promotion/annonce-mode.jpg',
    title: 'Mode et élégance',
    subtitle: 'Vêtements et accessoires',
    family: 'Maison',
  },
  {
    id: 'cuisine-vaisselle',
    image: '/img/promotion/annonce-cuisine.jpg',
    title: 'Cuisine et vaisselle',
    subtitle: 'Ustensiles et articles de table',
    family: 'Maison',
  },
  {
    id: 'entretien-nettoyage',
    image: '/img/promotion/annonce-entretien.jpg',
    title: 'Entretien et nettoyage',
    subtitle: 'Matériel et produits ménagers',
    family: 'Équipement',
  },
];

/** Filtre la vitrine de l'accueil (texte libre + famille sélectionnée). */
export function filterShowcase(
  tiles: PromoShowcaseTile[],
  query: string,
  filter: PromoFilter,
): PromoShowcaseTile[] {
  const needle = normalize(query.trim());
  return tiles.filter((tile) => {
    if (filter !== 'Tous' && tile.family !== filter) return false;
    if (!needle) return true;
    return normalize(`${tile.title} ${tile.subtitle}`).includes(needle);
  });
}

/* Visuel d'une annonce réelle : sa propre photo, sinon l'illustration produit. */
export function promoVisual(product: ProductItem): string {
  return resolveApiUrl(product.imageUrl) ?? '/img/produits/placeholder.svg';
}

/* Les annonces de la vitrine : publications approuvées, visiteur compris. */
export function usePublicPromotions() {
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    productsApi
      .publicShowcase()
      .then((rows) => {
        if (cancelled) return;
        setProducts(Array.isArray(rows) ? rows : []);
        setError('');
      })
      .catch(() => {
        if (cancelled) return;
        setProducts([]);
        setError('Les annonces sont momentanément indisponibles.');
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  return { products, loading, error };
}

interface PromoToolbarProps {
  query: string;
  filter: PromoFilter;
  /** Filtres proposés ; par défaut les quatre du prototype. */
  filters?: readonly PromoFilter[];
  onQuery: (value: string) => void;
  onFilter: (value: PromoFilter) => void;
  onReset: () => void;
}

/** Recherche, réinitialisation puis filtres, sur une même ligne. */
export function PromoToolbar({
  query,
  filter,
  filters = PROMO_FILTERS,
  onQuery,
  onFilter,
  onReset,
}: PromoToolbarProps) {
  return (
    <div className="ab-promo-toolbar" role="search">
      <label className="ab-promo-search">
        <span aria-hidden="true">⌕</span>
        <input
          type="search"
          value={query}
          onChange={(event) => onQuery(event.target.value)}
          placeholder="Rechercher une annonce"
          aria-label="Rechercher une annonce"
        />
      </label>
      <button type="button" className="ab-promo-reset" onClick={onReset}>
        ↺ Réinitialiser
      </button>
      <div className="ab-pills" role="group" aria-label="Filtrer les annonces par famille">
        {filters.map((item) => (
          <button
            key={item}
            type="button"
            className={`ab-pill${filter === item ? ' is-selected' : ''}`}
            aria-pressed={filter === item}
            onClick={() => onFilter(filter === item ? 'Tous' : item)}
          >
            {item}
          </button>
        ))}
      </div>
    </div>
  );
}

export function PromoEmpty({ children }: { children: ReactNode }) {
  return <div className="ab-empty ab-promo-empty">{children}</div>;
}

interface PromoShowcaseProps {
  tiles: PromoShowcaseTile[];
  onSelect: (tile: PromoShowcaseTile) => void;
}

/** Quatre affiches présentées comme les cartes « secteurs d'activité ». */
export function PromoShowcase({ tiles, onSelect }: PromoShowcaseProps) {
  return (
    <div className="ab-sector-grid">
      {tiles.map((tile, index) => (
        <button
          type="button"
          key={tile.id}
          className="ab-sector-card ab-sector-card--promo"
          onClick={() => onSelect(tile)}
          aria-label={`${tile.title} — se connecter ou créer un compte`}
        >
          <img src={tile.image} alt={tile.title} width={1280} height={853} loading="lazy" decoding="async" />
          <span className="ab-sector-card__overlay" aria-hidden="true" />
          <span className="ab-sector-card__content">
            <small>{String(index + 1).padStart(2, '0')}</small>
            <b>{tile.title}</b>
            <span>{tile.subtitle}</span>
          </span>
        </button>
      ))}
    </div>
  );
}

/** Affiche ouverte au clic : deux actions, « Créer un compte » à droite. */
export function PromoShowcaseDetail({ tile, onClose }: { tile: PromoShowcaseTile; onClose: () => void }) {
  return (
    <div className="ab-modal" role="dialog" aria-modal="true" aria-label={tile.title}>
      <div className="ab-modal__backdrop" onClick={onClose} />
      <div className="ab-modal__dialog">
        <button type="button" className="ab-modal__close" onClick={onClose} aria-label="Fermer">×</button>
        <img className="ab-modal__image" src={tile.image} alt={tile.title} />
        <h3>{tile.title}</h3>
        <p className="ab-modal__seller">{tile.subtitle}</p>
        <p className="ab-modal__desc">
          Pour découvrir les annonces disponibles et commander auprès des vendeurs All Business,
          connectez-vous ou créez votre compte.
        </p>
        <div className="ab-promo-actions">
          <Link className="ab-btn ab-btn--primary" to="/login">Se connecter</Link>
          <Link className="ab-btn ab-btn--outline" to="/register?profile=individual">Créer un compte</Link>
        </div>
      </div>
    </div>
  );
}

function priceOf(product: ProductItem): { current: number; old: number | null } {
  const promo = product.promoPriceFcfa ?? null;
  const base = product.priceFcfa ?? 0;
  if (promo !== null && promo > 0 && promo < base) return { current: promo, old: base };
  return { current: base, old: null };
}

interface PromoCardsProps {
  products: ProductItem[];
  onSelect: (product: ProductItem) => void;
}

/** Grille d'affiches — présentation de l'espace Promotion du prototype. */
export function PromoCards({ products, onSelect }: PromoCardsProps) {
  return (
    <div className="ab-product-grid ab-promo-grid">
      {products.map((product) => {
        const price = priceOf(product);
        return (
          <button
            type="button"
            className="ab-product-card"
            key={product.publicId}
            onClick={() => onSelect(product)}
          >
            <span className="ab-product-card__media">
              <img src={promoVisual(product)} alt={product.name} loading="lazy" decoding="async" />
              <span className="ab-product-card__label">
                {price.old ? 'Offre du moment' : product.categoryName || 'Annonce'}
              </span>
            </span>
            <span className="ab-product-card__copy">
              <h3>{product.name}</h3>
              <span className="ab-product-card__seller">
                Vendu par {product.seller?.name || 'un vendeur All Business'}
              </span>
              <span className="ab-product-card__price">
                {formatFcfa(price.current)}
                {price.old ? <s className="ab-product-card__old">{formatFcfa(price.old)}</s> : null}
              </span>
              <span className="ab-product-card__foot">
                <span>{product.categoryName || product.parentCategoryName || 'Boutique'}</span>
                <b>Consulter →</b>
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

interface PromoDetailProps {
  product: ProductItem;
  onClose: () => void;
}

/** Détail d'une annonce, commun à l'accueil et à la page « Toutes les annonces ». */
export function PromoDetail({ product, onClose }: PromoDetailProps) {
  const price = priceOf(product);
  return (
    <div className="ab-modal" role="dialog" aria-modal="true" aria-label={product.name}>
      <div className="ab-modal__backdrop" onClick={onClose} />
      <div className="ab-modal__dialog">
        <button type="button" className="ab-modal__close" onClick={onClose} aria-label="Fermer">×</button>
        <img className="ab-modal__image" src={promoVisual(product)} alt={product.name} />
        <h3>{product.name}</h3>
        <p className="ab-modal__seller">
          Vendu par {product.seller?.name || 'un vendeur All Business'}
          {product.categoryName ? ` · ${product.categoryName}` : ''}
        </p>
        <p className="ab-modal__price">
          {formatFcfa(price.current)}
          {price.old ? <s className="ab-product-card__old">{formatFcfa(price.old)}</s> : null}
        </p>
        <p className="ab-modal__desc">
          {product.description || 'Aucune description complémentaire fournie par le vendeur.'}
        </p>
        <p className="ab-hint">
          Pour commander, connectez-vous ou créez un compte : la commande est suivie par All Business.
        </p>
        <div className="ab-modal__actions">
          <Link className="ab-btn ab-btn--primary" to="/login">Se connecter</Link>
          <Link className="ab-btn ab-btn--outline" to="/register?profile=individual">Créer un compte</Link>
        </div>
      </div>
    </div>
  );
}
