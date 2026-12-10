// Helpers partagés de l'espace vendeur — produits.
import type { CatalogNode, ProductItem } from '../../api/endpoints';

export type StatusTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';

export const PRODUCT_STATUS: Record<string, { label: string; tone: StatusTone }> = {
  published: { label: 'Publié', tone: 'success' },
  pending_review: { label: 'En attente de validation', tone: 'warning' },
  rejected: { label: 'Refusé', tone: 'danger' },
  draft: { label: 'Brouillon', tone: 'neutral' },
  archived: { label: 'Suspendu', tone: 'neutral' },
};

export function statusMeta(status: string): { label: string; tone: StatusTone } {
  return PRODUCT_STATUS[status] ?? { label: status, tone: 'neutral' };
}

export type StockState = 'in_stock' | 'low' | 'out_of_stock';

export function stockState(product: Pick<ProductItem, 'stockQuantity' | 'lowStockThreshold' | 'availability'>): StockState {
  const quantity = product.stockQuantity ?? 0;
  const threshold = product.lowStockThreshold ?? 5;
  if (product.availability === 'out_of_stock' || quantity <= 0) return 'out_of_stock';
  if (quantity <= threshold) return 'low';
  return 'in_stock';
}

export const STOCK_LABEL: Record<StockState, string> = {
  in_stock: 'En stock',
  low: 'Stock faible',
  out_of_stock: 'Rupture de stock',
};

export function findCategory(
  tree: CatalogNode[],
  id?: number | null,
): { root: CatalogNode; child?: CatalogNode } | null {
  if (!id) return null;
  for (const root of tree) {
    if (root.id === id) return { root };
    const child = root.children?.find((c) => c.id === id);
    if (child) return { root, child };
  }
  return null;
}

export function categoryLabel(product: ProductItem): string {
  if (product.parentCategoryName && product.categoryName) {
    return `${product.parentCategoryName} / ${product.categoryName}`;
  }
  return product.categoryName || '—';
}

export const DELIVERY_LABEL: Record<string, string> = {
  home: 'Livraison à domicile',
  pickup: 'Retrait à un lieu convenu',
  both: 'Livraison ou retrait',
};
