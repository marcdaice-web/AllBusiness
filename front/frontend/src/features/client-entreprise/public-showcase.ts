// Visuels RÉELS présentés dans la vitrine « Espace promotion » de la page
// publique ALL BUSINESS (/img/promotion). L'espace Client particulier les
// réutilise tels quels : aucune image générique ou fictive n'est substituée.
export interface ShowcaseProduct {
  id: string;
  image: string;
  alt: string;
  name: string;
  seller: string;
  priceFcfa: number;
  oldPriceFcfa?: number;
  /** Secteur commercial utilisé par le filtre « Secteur ». */
  sector: string;
  /** Catégorie utilisée par le filtre « Catégorie ». */
  category: string;
  description: string;
}

export const SHOWCASE_PRODUCTS: ShowcaseProduct[] = [
  {
    id: 'showcase-mode-selection',
    image: '/img/promotion/mode-selection.jpg',
    alt: 'Sélection mode : sneakers, chemises, montres, cravates et ceintures',
    name: 'Sélection mode & accessoires',
    seller: 'All Business Mode',
    priceFcfa: 25000,
    sector: 'Mode',
    category: 'Mode & accessoires',
    description:
      'Une sélection complète d’accessoires et de pièces mode : sneakers en cuir, chemises, montres, cravates et ceintures. Chaque article est vérifié avant mise en vente.',
  },
  {
    id: 'showcase-mode-baskets',
    image: '/img/promotion/mode-baskets.jpg',
    alt: 'Baskets en cuir blanc',
    name: 'Baskets en cuir blanc',
    seller: 'All Business Mode',
    priceFcfa: 6000,
    oldPriceFcfa: 7500,
    sector: 'Mode',
    category: 'Mode & accessoires',
    description:
      'Baskets unisexes en cuir, semelle souple et respirante. Pointures 38 à 45 disponibles, coloris blanc.',
  },
  {
    id: 'showcase-mode-chemises',
    image: '/img/promotion/mode-chemises.jpg',
    alt: 'Chemises en coton empilées et baskets en cuir blanc',
    name: 'Chemises en coton',
    seller: 'All Business Mode',
    priceFcfa: 12000,
    sector: 'Mode',
    category: 'Mode & accessoires',
    description:
      'Chemises en coton de qualité, coupe classique, tailles S à XXL. Coloris unis et rayés disponibles.',
  },
  {
    id: 'showcase-mode-montres',
    image: '/img/promotion/mode-montres.jpg',
    alt: 'Montres classiques et cravates en soie',
    name: 'Montre classique bracelet cuir',
    seller: 'All Business Mode',
    priceFcfa: 38000,
    oldPriceFcfa: 45000,
    sector: 'Mode',
    category: 'Mode & accessoires',
    description:
      'Montre à quartz, boîtier acier, bracelet cuir véritable. Livrée dans son écrin avec garantie 12 mois. Cravates en soie disponibles.',
  },
  {
    id: 'showcase-beaute-selection',
    image: '/img/promotion/beaute-selection.jpg',
    alt: 'Sélection beauté : soins Nivea, parfum Miss Dior, maquillage et pinceaux',
    name: 'Sélection beauté & soins',
    seller: 'Beauté & Soins',
    priceFcfa: 18000,
    sector: 'Beauté',
    category: 'Beauté & soins',
    description:
      'Coffret de soins et parfums : crèmes hydratantes, parfum, maquillage et pinceaux. Produits authentiques, conservation contrôlée.',
  },
  {
    id: 'showcase-beaute-parfum',
    image: '/img/promotion/beaute-parfum.jpg',
    alt: 'Crème Nivea et parfum Miss Dior',
    name: 'Crème Nivea',
    seller: 'Beauté & Soins',
    priceFcfa: 5500,
    oldPriceFcfa: 7500,
    sector: 'Beauté',
    category: 'Beauté & soins',
    description:
      'Crème de soin hydratante pour le visage et le corps, pot de 200 ml. Convient à tous les types de peau.',
  },
  {
    id: 'showcase-beaute-maquillage',
    image: '/img/promotion/beaute-maquillage.jpg',
    alt: 'Palette de fards à paupières',
    name: 'Palette fards',
    seller: 'Beauté & Soins',
    priceFcfa: 7000,
    oldPriceFcfa: 10000,
    sector: 'Beauté',
    category: 'Beauté & soins',
    description:
      'Palette de fards à paupières aux teintes nude et bronze, miroir intégré et pinceau applicateur.',
  },
  {
    id: 'showcase-beaute-levres',
    image: '/img/promotion/beaute-levres.jpg',
    alt: 'Rouge à lèvres, parfum et gel douche',
    name: 'Rouge à lèvres',
    seller: 'Beauté & Soins',
    priceFcfa: 3500,
    oldPriceFcfa: 5000,
    sector: 'Beauté',
    category: 'Beauté & soins',
    description:
      'Rouge à lèvres longue tenue, finition satinée. Coloris rouge profond, format 3,5 g.',
  },
  {
    id: 'showcase-ustensiles',
    image: '/img/promotion/ustensiles-ceramique.jpg',
    alt: 'Assiettes et verres en céramique blanche',
    name: 'Assiettes en céramique (lot de 4)',
    seller: 'Maison & Table ALL BUSINESS',
    priceFcfa: 9000,
    sector: 'Maison',
    category: 'Maison & table',
    description:
      'Lot de quatre assiettes en céramique blanche, bord doré, compatibles lave-vaisselle. Verres assortis disponibles.',
  },
];

/** Secteurs proposés par le filtre (les neuf produits publics + le reste du catalogue). */
export const SHOWCASE_SECTORS = ['Mode', 'Beauté', 'Maison'];
export const OTHER_SECTOR = 'Autres produits';

/* Correspondance mot-clé → photo réelle de la vitrine publique. */
const IMAGE_RULES: { pattern: RegExp; image: string }[] = [
  { pattern: /basket|chaussure|sneaker|soulier/i, image: '/img/promotion/mode-baskets.jpg' },
  { pattern: /montre|bracelet|cravate|costume/i, image: '/img/promotion/mode-montres.jpg' },
  { pattern: /sac|sacoche|valise|ceinture|lunette|bijou|accessoire/i, image: '/img/promotion/mode-selection.jpg' },
  { pattern: /chemise|pantalon|jean|t-?shirt|robe|veste|v[êe]tement|textile/i, image: '/img/promotion/mode-chemises.jpg' },
  { pattern: /parfum|cr[èe]me|beaut[ée]|soin|cosm[ée]tique|nivea|lotion|hydratant/i, image: '/img/promotion/beaute-parfum.jpg' },
  { pattern: /maquillage|palette|fard|rouge [àa] l[èe]vres|pinceau/i, image: '/img/promotion/beaute-maquillage.jpg' },
  { pattern: /ustensile|casserole|cuill[èe]re|cuisine|vaisselle|assiette|verre|c[ée]ramique|table|louche|fouet/i, image: '/img/promotion/ustensiles-ceramique.jpg' },
];

/** Photo réelle à afficher pour une annonce quand son visuel est absent ou illustratif. */
export function realPhotoForProduct(name: string, category?: string | null): string | null {
  const haystack = `${name} ${category ?? ''}`;
  const rule = IMAGE_RULES.find((r) => r.pattern.test(haystack));
  return rule ? rule.image : null;
}

/** Vrai si l'URL pointe vers une photographie (par opposition à une illustration SVG). */
export function isPhotograph(url: string | null | undefined): boolean {
  if (!url) return false;
  return /\.(jpe?g|png|webp|avif)(\?.*)?$/i.test(url);
}

/** Catégories exclues de la rubrique : seuls les visuels de la page publique sont conservés. */
export const EXCLUDED_CATEGORY = /alimentation|restauration|traiteur|bouche/i;
