import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { authenticate } from '../../common/middlewares/authenticate.middleware.js';
import { requirePermission } from '../../common/middlewares/authorize.middleware.js';
import { validate } from '../../common/middlewares/validate.middleware.js';
import { productImageUpload } from '../../common/middlewares/upload.middleware.js';
import { ok } from '../../common/http.js';
import { AppError } from '../../common/errors/app-error.js';
import { verifyPassword } from '../../common/utils/security.js';
import { query, queryOne } from '../../config/database.js';
import { audit } from '../../common/utils/audit.js';
import { notify, notifyRoles } from '../../common/utils/notifications.js';
import { ensureUnique } from '../../common/utils/reference-generator.js';
import { registerUploadedFile } from '../kyc/kyc.service.js';
import { moveToTrash } from '../../common/utils/trash.js';
import { renderTablePdf } from '../exports/exports.render.js';

/**
 * Publications « produits » des vendeurs (§5.1, profil Vendeur) — avec VALIDATION.
 *  · un VENDEUR dépose ses articles : secteur, sous-catégorie, nom, description, prix en FCFA,
 *    visuel, prix promotionnel facultatif et origine du bien (personnel / boutique / autre) ;
 *  · toute publication déposée part en « pending_review » et n'est visible par les
 *    clients qu'APRÈS approbation par l'administrateur principal (§7 du cahier — les
 *    demandes de publication sont soumises à sa validation) ;
 *  · TOUS les comptes connectés (dont les clients) consultent les APPROUVÉES ;
 *  · la vitrine publique (page de présentation) ne lit que les publications APPROUVÉES ;
 *  · seule la propriété du compte ou le droit `product.view_all` permet de modifier ;
 *    une modification du vendeur repasse par la validation avant republication.
 */

const PRODUCT_IMAGE_PREFIX = '/api/v1/products/images/';

const imageUrlSchema = z
  .string()
  .trim()
  .max(500)
  .refine(
    (value) =>
      value === '' ||
      value.startsWith('/img/') ||
      value.startsWith(PRODUCT_IMAGE_PREFIX) ||
      /^https?:\/\//i.test(value),
    "Le visuel doit être une image téléversée ou une adresse d'image valide",
  )
  .optional();

const gallerySchema = z.array(imageUrlSchema.unwrap()).max(6, 'Six photos maximum par produit');

const productSchema = z
  .object({
    name: z.string().trim().min(2, 'Le nom du produit est requis (2 caractères minimum)').max(120),
    /** Marque facultative (mode, électroménager, etc.). */
    brand: z.string().trim().max(120).nullable().optional(),
    description: z.string().trim().max(1000).default(''),
    imageUrl: imageUrlSchema,
    /** Galerie : la photo principale reste `imageUrl`, les autres suivent ici. */
    gallery: gallerySchema.optional(),
    /** Enregistrement en brouillon : seuls le nom et l’identité du produit sont exigés. */
    draft: z.boolean().optional(),
    stockQuantity: z.number().int('La quantité est un entier').min(0, 'La quantité ne peut pas être négative').max(1_000_000).optional(),
    lowStockThreshold: z.number().int().min(0).max(1_000_000).optional(),
    availability: z.enum(['in_stock', 'out_of_stock']).optional(),
    deliveryMode: z.enum(['home', 'pickup', 'both']).nullable().optional(),
    deliveryDetails: z.string().trim().max(500).nullable().optional(),
    priceFcfa: z
      .number({ invalid_type_error: 'Le prix doit être un nombre en FCFA' })
      .int('Le prix est exprimé en FCFA entiers')
      .min(0, 'Le prix ne peut pas être négatif')
      .max(1_000_000_000)
      .default(0),
    /** Prix promotionnel FACULTATIF (affiché à la place du prix initial, qui reste barré). */
    promoPriceFcfa: z
      .number({ invalid_type_error: 'Le prix promotionnel doit être un nombre en FCFA' })
      .int('Le prix promotionnel est exprimé en FCFA entiers')
      .min(0, 'Le prix promotionnel ne peut pas être négatif')
      .max(1_000_000_000)
      .nullable()
      .optional(),
    /** Sous-catégorie du catalogue (migration 028) : optionnelle, 1ᵉʳ ou 2ᵈ niveau. */
    categoryId: z.number({ invalid_type_error: 'La catégorie doit être un identifiant' }).int().positive().optional(),
    /** Origine du bien : personnel, boutique / activité commerciale, ou autre bien autorisé. */
    ownership: z.enum(['personal', 'shop', 'other']).default('shop'),
    /** Vendeur propriétaire : renseigné UNIQUEMENT par l'administrateur (product.review). */
    ownerPublicId: z.string().trim().max(40).optional(),
  })
  .superRefine((value, ctx) => {
    if (!value.draft && value.description.trim().length < 2) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['description'],
        message: 'La description est requise (2 caractères minimum)',
      });
    }
    if (
      value.promoPriceFcfa !== undefined &&
      value.promoPriceFcfa !== null &&
      value.promoPriceFcfa >= value.priceFcfa
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['promoPriceFcfa'],
        message: 'Le prix promotionnel doit être inférieur au prix initial',
      });
    }
  });

const listQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  mine: z.enum(['0', '1']).optional(),
  /** Filtre réservé à la vérification (permission product.review). */
  status: z.enum(['pending_review', 'published', 'rejected', 'draft', 'archived']).optional(),
});

const reviewSchema = z.object({
  action: z.enum(['approve', 'reject']),
  reason: z.string().trim().max(500).optional(),
});

export const productsRouter = Router();

const saleSchema = z.object({
  saleAmountFcfa: z.number().int().positive().max(1_000_000_000),
  buyerName: z.string().trim().min(2).max(160),
  buyerPhone: z.string().trim().regex(/^\+?[0-9]{8,15}$/).optional(),
  buyerEmail: z.string().trim().email().max(190).optional(),
  commissionRatePct: z.number().min(5, 'La commission minimale est de 5 %').max(30).multipleOf(0.5).default(5),
});

const orderSchema = z.object({
  quantity: z.number().int().min(1).max(999).default(1),
  phone: z.string().trim().regex(/^\+?[0-9]{8,15}$/),
  preference: z.string().trim().max(500).optional(),
});

const orderStatusSchema = z.object({
  status: z.enum(['received','pending','confirmed','preparing','shipped','delivered','completed','cancelled']),
});

const productReviewSchema = z.object({
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().max(1000).optional(),
});

const reviewReplySchema = z.object({
  reply: z.string().trim().min(1).max(1000),
});

const reviewUpdateSchema = z.object({
  rating: z.number().int().min(1).max(5).optional(),
  comment: z.string().trim().max(1000).optional(),
});

const commissionPaymentSchema = z.object({
  amount: z.number().int().positive().max(1_000_000_000),
  method: z.enum(['mtn_momo', 'airtel_money']),
  externalReference: z.string().trim().min(3).max(80).optional(),
  proofFileId: z.string().trim().max(40).optional(),
});



const LIKE = (raw: string): string => `%${raw.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

const SELECT_COLUMNS = `
  p.public_id, p.name, p.brand, p.description, p.image_url, p.gallery, p.price_fcfa, p.promo_price_fcfa,
  p.stock_quantity, p.low_stock_threshold, p.availability, p.delivery_mode, p.delivery_details,
  p.ownership, p.status, p.review_reason, p.reviewed_at, p.created_at, p.updated_at,
  p.category_id, sc.name AS category_name, pc.name AS parent_category_name,
  (SELECT COUNT(*) FROM product_sales ps WHERE ps.product_id = p.id AND ps.status = 'confirmed') AS sales_count,
  (SELECT COALESCE(AVG(r.rating), 0) FROM product_reviews r WHERE r.product_id = p.id AND r.status = 'published') AS avg_rating,
  (SELECT COUNT(*) FROM product_reviews r WHERE r.product_id = p.id AND r.status = 'published') AS review_count,
  u.public_id AS owner_public_id, u.first_name AS owner_first_name, u.last_name AS owner_last_name,
  u.business_name AS owner_business_name, u.account_type AS owner_account_type,
  u.city AS owner_city, u.zone AS owner_zone
`;

function sellerName(row: {
  owner_business_name?: string | null;
  owner_first_name?: string | null;
  owner_last_name?: string | null;
}): string {
  const person = `${row.owner_first_name ?? ''} ${row.owner_last_name ?? ''}`.trim();
  return row.owner_business_name || person || 'Vendeur ALL BUSINESS';
}

function mapProduct(r: Record<string, unknown>) {
  return {
    publicId: String(r.public_id),
    name: String(r.name),
    description: String(r.description),
    imageUrl: r.image_url ? String(r.image_url) : null,
    priceFcfa: Number(r.price_fcfa),
    promoPriceFcfa: r.promo_price_fcfa === null || r.promo_price_fcfa === undefined
      ? null
      : Number(r.promo_price_fcfa),
    ownership: String(r.ownership ?? 'shop'),
    status: String(r.status),
    reviewReason: r.review_reason ? String(r.review_reason) : null,
    reviewedAt: r.reviewed_at ?? null,
    categoryId: r.category_id ? Number(r.category_id) : null,
    categoryName: r.category_name ? String(r.category_name) : null,
    parentCategoryName: r.parent_category_name ? String(r.parent_category_name) : null,
    brand: r.brand ? String(r.brand) : null,
    gallery: Array.isArray(r.gallery)
      ? (r.gallery as unknown[]).map(String)
      : typeof r.gallery === 'string' && r.gallery
        ? (JSON.parse(r.gallery) as unknown[]).map(String)
        : [],
    stockQuantity: Number(r.stock_quantity ?? 0),
    lowStockThreshold: Number(r.low_stock_threshold ?? 5),
    availability: String(r.availability ?? 'in_stock'),
    deliveryMode: r.delivery_mode ? String(r.delivery_mode) : null,
    deliveryDetails: r.delivery_details ? String(r.delivery_details) : null,
    salesCount: Number(r.sales_count ?? 0),
    averageRating: Number(r.avg_rating ?? 0),
    reviewCount: Number(r.review_count ?? 0),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    seller: {
      publicId: String(r.owner_public_id),
      name: sellerName({
        owner_business_name: (r.owner_business_name ?? null) as string | null,
        owner_first_name: (r.owner_first_name ?? null) as string | null,
        owner_last_name: (r.owner_last_name ?? null) as string | null,
      }),
      accountType: String(r.owner_account_type),
      city: r.owner_city ? String(r.owner_city) : null,
      zone: r.owner_zone ? String(r.owner_zone) : null,
    },
  };
}

/**
 * GET /api/v1/products/public — vitrine de la page de présentation (visiteur).
 * Uniquement les publications APPROUVÉES par l'administration, avec visuel et prix.
 */
productsRouter.get('/public', async (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 120) : '';
  const where = ["p.status = 'published'"];
  const params: unknown[] = [];
  if (q) {
    where.push('(p.name LIKE ? OR p.description LIKE ?)');
    params.push(LIKE(q), LIKE(q));
  }
  // Même ordre et même volume que l'onglet « Approuvées » de la gestion des
  // publications : la vitrine et l'administration affichent exactement la même liste.
  const rows = await query<Record<string, unknown>[]>(
    `SELECT ${SELECT_COLUMNS}
     FROM products p JOIN users u ON u.id = p.owner_user_id
     LEFT JOIN product_categories sc ON sc.id = p.category_id
     LEFT JOIN product_categories pc ON pc.id = sc.parent_id
     WHERE ${where.join(' AND ')}
     ORDER BY p.created_at DESC, p.id DESC
     LIMIT 200`,
    params,
  );
  ok(res, rows.map(mapProduct));
});

/**
 * GET /api/v1/products/categories — catalogue des PRODUITS commercialisés
 * (six catégories principales et leurs sous-catégories). Distinct des secteurs de
 * services utilisés par les demandes et les prestataires.
 */
productsRouter.get('/categories', async (_req, res) => {
  const rows = await query<{
    id: number;
    parent_id: number | null;
    name: string;
    slug: string;
    position: number;
  }[]>(
    `SELECT id, parent_id, name, slug, position FROM product_categories
     WHERE status = 'active' ORDER BY position ASC, id ASC`,
  );
  const nodes = rows.map((row) => ({
    id: Number(row.id),
    parentId: row.parent_id ? Number(row.parent_id) : null,
    name: row.name,
    slug: row.slug,
    description: null,
    status: 'active' as const,
  }));
  const roots = nodes
    .filter((node) => node.parentId === null)
    .map((node) => ({ ...node, children: nodes.filter((child) => child.parentId === node.id) }));
  ok(res, roots);
});

/** GET /api/v1/products/images/:filePublicId — visuel public d'une annonce publiée. */
productsRouter.get('/images/:filePublicId', async (req, res) => {
  const file = await queryOne<{ storage_path: string; mime_type: string; original_name: string }>(
    `SELECT sf.storage_path, sf.mime_type, sf.original_name
     FROM stored_files sf
     WHERE sf.public_id = ? AND sf.purpose = 'other'
       AND EXISTS (
         SELECT 1 FROM products p
         WHERE p.image_url = CONCAT('/api/v1/products/images/', sf.public_id)
       )`,
    [req.params.filePublicId],
  );
  if (!file) throw AppError.notFound('Image introuvable');
  const fullPath = path.resolve(process.cwd(), process.env.STORAGE_DIR ?? './storage', file.storage_path);
  if (!fs.existsSync(fullPath)) throw AppError.notFound('Image introuvable');
  res.setHeader('Content-Type', file.mime_type);
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.setHeader('Content-Disposition', `inline; filename="${file.original_name}"`);
  res.sendFile(fullPath);
});

/** GET /api/v1/products/sales — ventes et commissions (vendeur : les siennes ; finance/admin : toutes). */
productsRouter.get(
  '/sales',
  authenticate,
  requirePermission('sale.view_own', 'sale.view_all'),
  async (req, res) => {
    const auth = req.auth!;
    const canSeeAll = auth.permissions.has('sale.view_all');
    const rows = await query<Record<string, unknown>[]>(
      `SELECT s.public_id, s.product_name, s.buyer_name, s.buyer_phone, s.buyer_email,
              s.sale_amount, s.commission_rate_bp, s.commission_amount, s.status, s.sold_at,
              u.public_id AS seller_public_id,
              COALESCE(u.business_name, TRIM(CONCAT(COALESCE(u.first_name, ''), ' ', COALESCE(u.last_name, '')))) AS seller_name,
              p.public_id AS product_public_id, p.image_url AS product_image_url,
              sc.name AS category_name, pc.name AS parent_category_name
       FROM product_sales s
       JOIN users u ON u.id = s.seller_user_id
       LEFT JOIN products p ON p.id = s.product_id
       LEFT JOIN product_categories sc ON sc.id = p.category_id
       LEFT JOIN product_categories pc ON pc.id = sc.parent_id
       ${canSeeAll ? '' : 'WHERE s.seller_user_id = ?'}
       ORDER BY s.sold_at DESC, s.id DESC
       LIMIT 300`,
      canSeeAll ? [] : [auth.id],
    );
    ok(
      res,
      rows.map((r) => ({
        publicId: String(r.public_id),
        productName: String(r.product_name),
        productPublicId: r.product_public_id ? String(r.product_public_id) : null,
        productImageUrl: r.product_image_url ? String(r.product_image_url) : null,
        sellerPublicId: String(r.seller_public_id),
        sellerName: String(r.seller_name ?? 'Vendeur ALL BUSINESS'),
        buyerName: String(r.buyer_name),
        buyerPhone: r.buyer_phone ? String(r.buyer_phone) : null,
        buyerEmail: r.buyer_email ? String(r.buyer_email) : null,
        saleAmountFcfa: Number(r.sale_amount),
        commissionRatePct: Number(r.commission_rate_bp) / 100,
        commissionAmountFcfa: Number(r.commission_amount),
        netSellerFcfa: Number(r.sale_amount) - Number(r.commission_amount),
        categoryName: r.category_name ? String(r.category_name) : null,
        parentCategoryName: r.parent_category_name ? String(r.parent_category_name) : null,
        status: String(r.status),
        soldAt: r.sold_at,
      })),
    );
  },
);

/**
 * GET /api/v1/products/mine.pdf — export PDF de la liste des produits du vendeur.
 * Les mêmes filtres que le tableau (recherche, catégorie, sous-catégorie, statut,
 * disponibilité) sont appliqués pour que l'export reflète exactement la liste affichée.
 */
productsRouter.get(
  '/mine.pdf',
  authenticate,
  requirePermission('product.manage_own', 'product.view_all'),
  async (req, res) => {
    const auth = req.auth!;
    const canSeeAll = auth.permissions.has('product.view_all');
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 120) : '';
    const categoryId = Number(req.query.categoryId);
    const subCategoryId = Number(req.query.subCategoryId);
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const stock = typeof req.query.stock === 'string' ? req.query.stock.trim() : '';

    const where: string[] = [];
    const params: unknown[] = [];
    if (!canSeeAll) {
      where.push('p.owner_user_id = ?');
      params.push(auth.id);
    }
    if (q) {
      where.push('(p.name LIKE ? OR p.public_id LIKE ?)');
      params.push(LIKE(q), LIKE(q));
    }
    if (Number.isInteger(categoryId) && categoryId > 0) {
      where.push('(p.category_id = ? OR sc.parent_id = ?)');
      params.push(categoryId, categoryId);
    }
    if (Number.isInteger(subCategoryId) && subCategoryId > 0) {
      where.push('p.category_id = ?');
      params.push(subCategoryId);
    }
    if (status && ['pending_review', 'published', 'rejected', 'draft', 'archived'].includes(status)) {
      where.push('p.status = ?');
      params.push(status);
    }
    if (stock === 'in_stock') {
      where.push("p.availability = 'in_stock' AND p.stock_quantity > 0");
    } else if (stock === 'out_of_stock') {
      where.push("(p.availability = 'out_of_stock' OR p.stock_quantity <= 0)");
    } else if (stock === 'low') {
      where.push('p.stock_quantity > 0 AND p.stock_quantity <= p.low_stock_threshold');
    }

    const rows = await query<Record<string, unknown>[]>(
      `SELECT ${SELECT_COLUMNS}
       FROM products p JOIN users u ON u.id = p.owner_user_id
       LEFT JOIN product_categories sc ON sc.id = p.category_id
       LEFT JOIN product_categories pc ON pc.id = sc.parent_id
       ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
       ORDER BY p.created_at DESC, p.id DESC
       LIMIT 500`,
      params,
    );
    const products = rows.map(mapProduct);
    const statusLabels: Record<string, string> = {
      published: 'Publié',
      pending_review: 'En attente',
      draft: 'Brouillon',
      rejected: 'Refusé',
      archived: 'Archivé',
    };
    const filters: string[] = [];
    if (q) filters.push(`recherche « ${q} »`);
    if (Number.isInteger(subCategoryId) && subCategoryId > 0) filters.push('sous-catégorie');
    else if (Number.isInteger(categoryId) && categoryId > 0) filters.push('catégorie');
    if (status) filters.push(`statut « ${statusLabels[status] ?? status} »`);
    if (stock === 'in_stock') filters.push('en stock');
    if (stock === 'out_of_stock') filters.push('rupture de stock');
    if (stock === 'low') filters.push('stock faible');

    const pdf = await renderTablePdf({
      title: 'Mes produits',
      subtitle: `${products.length} produit(s)${filters.length ? ` — filtres : ${filters.join(', ')}` : ''} — ${new Date().toLocaleDateString('fr-FR')}`,
      headers: ['Référence', 'Produit', 'Catégorie', 'Prix (FCFA)', 'Stock', 'Ventes', 'Statut', 'Ajouté le'],
      rows: products.map((p) => [
        p.publicId,
        p.name,
        [p.parentCategoryName, p.categoryName].filter(Boolean).join(' / ') || '—',
        p.promoPriceFcfa != null
          ? `${p.promoPriceFcfa.toLocaleString('fr-FR')} (promo)`
          : p.priceFcfa.toLocaleString('fr-FR'),
        p.stockQuantity,
        p.salesCount,
        statusLabels[p.status] ?? p.status,
        p.createdAt ? new Date(String(p.createdAt)).toLocaleDateString('fr-FR') : '—',
      ]),
    });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="mes-produits-${new Date().toISOString().slice(0, 10)}.pdf"`);
    res.send(pdf);
  },
);

/** POST /api/v1/products/:publicId/sales — enregistrer une vente issue de la mise en relation. */
productsRouter.post(
  '/:publicId/sales',
  authenticate,
  requirePermission('sale.record'),
  validate(saleSchema),
  async (req, res) => {
    const auth = req.auth!;
    const product = await queryOne<{ id: number; owner_user_id: number; name: string; status: string }>(
      'SELECT id, owner_user_id, name, status FROM products WHERE public_id = ?',
      [req.params.publicId],
    );
    if (!product) throw AppError.notFound('Publication introuvable');
    if (product.owner_user_id !== auth.id && !auth.permissions.has('product.view_all') && !auth.permissions.has('product.review')) {
      throw AppError.forbidden('Vous ne pouvez enregistrer une vente que pour vos propres publications');
    }
    if (product.status !== 'published') {
      throw AppError.invalidTransition('Une vente ne peut être enregistrée que sur une publication approuvée')
    }
    const body = req.body as z.infer<typeof saleSchema>;
    const commissionBp = Math.round(body.commissionRatePct * 100);
    if (commissionBp < 500) throw AppError.validation('La commission ALL BUSINESS ne peut pas être inférieure à 5 %');
    const commissionAmount = Math.floor((body.saleAmountFcfa * commissionBp) / 10000);
    const salePublicId = await ensureUnique('product_sales', 'SAL');

    await query(
      `INSERT INTO product_sales
        (public_id, product_id, product_name, seller_user_id, buyer_name, buyer_phone, buyer_email,
         sale_amount, commission_rate_bp, commission_amount, status, recorded_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'confirmed', ?)`,
      [
        salePublicId,
        product.id,
        product.name,
        product.owner_user_id,
        body.buyerName,
        body.buyerPhone ?? null,
        body.buyerEmail ?? null,
        body.saleAmountFcfa,
        commissionBp,
        commissionAmount,
        auth.id,
      ],
    );
    await audit({
      actorId: auth.id,
      actorLabel: auth.publicId,
      action: 'sale.recorded',
      entityType: 'product_sale',
      entityId: salePublicId,
      context: {
        product: product.name,
        buyerName: body.buyerName,
        saleAmountFcfa: body.saleAmountFcfa,
        commissionRatePct: body.commissionRatePct,
        commissionAmount,
      },
    });
    ok(
      res,
      {
        publicId: salePublicId,
        saleAmountFcfa: body.saleAmountFcfa,
        commissionRatePct: body.commissionRatePct,
        commissionAmountFcfa: commissionAmount,
        netSellerFcfa: body.saleAmountFcfa - commissionAmount,
      },
      undefined,
      201,
    );
  },
);

/** GET /api/v1/products/orders — commandes reçues par le vendeur (ou toutes pour finance/admin). */
productsRouter.get(
  '/orders',
  authenticate,
  requirePermission('sale.view_own', 'sale.view_all'),
  async (req, res) => {
    const auth = req.auth!;
    const canSeeAll = auth.permissions.has('sale.view_all');
    const rows = await query<Record<string, unknown>[]>(
      `SELECT o.public_id, o.product_id, o.product_name, o.quantity, o.unit_price, o.total_amount,
              o.commission_rate_bp, o.commission_amount, o.net_seller_amount, o.buyer_phone,
              o.preference, o.status, o.created_at, o.updated_at,
              s.public_id AS seller_public_id,
              COALESCE(s.business_name, TRIM(CONCAT(COALESCE(s.first_name, ''), ' ', COALESCE(s.last_name, '')))) AS seller_name,
              b.public_id AS buyer_public_id,
              COALESCE(b.business_name, TRIM(CONCAT(COALESCE(b.first_name, ''), ' ', COALESCE(b.last_name, '')))) AS buyer_name
       FROM product_orders o
       JOIN users s ON s.id = o.seller_user_id
       JOIN users b ON b.id = o.buyer_user_id
       ${canSeeAll ? '' : 'WHERE o.seller_user_id = ?'}
       ORDER BY o.created_at DESC, o.id DESC
       LIMIT 300`,
      canSeeAll ? [] : [auth.id],
    );
    ok(res, rows.map((r) => ({
      publicId: String(r.public_id),
      productName: String(r.product_name),
      sellerPublicId: String(r.seller_public_id),
      sellerName: String(r.seller_name ?? 'Vendeur ALL BUSINESS'),
      buyerPublicId: String(r.buyer_public_id),
      buyerName: String(r.buyer_name ?? 'Client'),
      quantity: Number(r.quantity),
      unitPriceFcfa: Number(r.unit_price),
      totalAmountFcfa: Number(r.total_amount),
      commissionRatePct: Number(r.commission_rate_bp) / 100,
      commissionAmountFcfa: Number(r.commission_amount),
      netSellerFcfa: Number(r.net_seller_amount),
      buyerPhone: r.buyer_phone ? String(r.buyer_phone) : null,
      preference: r.preference ? String(r.preference) : null,
      status: String(r.status),
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    })));
  },
);

/** GET /api/v1/products/orders/mine — commandes passées par le client connecté. */
productsRouter.get(
  '/orders/mine',
  authenticate,
  async (req, res) => {
    const auth = req.auth!;
    const rows = await query<Record<string, unknown>[]>(
      `SELECT o.public_id, o.product_name, o.quantity, o.total_amount, o.status, o.created_at, o.updated_at,
              p.public_id AS product_public_id, p.image_url AS product_image_url,
              s.public_id AS seller_public_id, s.avatar_url AS seller_avatar_url,
              COALESCE(s.business_name, TRIM(CONCAT(COALESCE(s.first_name, ''), ' ', COALESCE(s.last_name, '')))) AS seller_name,
              rv.public_id AS review_public_id, rv.rating AS review_rating, rv.comment AS review_comment,
              rv.vendor_reply AS review_reply
       FROM product_orders o
       JOIN users s ON s.id = o.seller_user_id
       LEFT JOIN products p ON p.id = o.product_id
       LEFT JOIN product_reviews rv ON rv.order_id = o.id AND rv.buyer_user_id = o.buyer_user_id
       WHERE o.buyer_user_id = ?
       ORDER BY o.created_at DESC, o.id DESC
       LIMIT 300`,
      [auth.id],
    );
    ok(res, rows.map((r) => ({
      publicId: String(r.public_id),
      productPublicId: r.product_public_id ? String(r.product_public_id) : null,
      productName: String(r.product_name),
      productImageUrl: r.product_image_url ? String(r.product_image_url) : null,
      sellerPublicId: String(r.seller_public_id),
      sellerAvatarUrl: r.seller_avatar_url ? `/api/v1/users/${r.seller_public_id}/avatar` : null,
      sellerName: String(r.seller_name ?? 'Vendeur ALL BUSINESS'),
      quantity: Number(r.quantity),
      totalAmountFcfa: Number(r.total_amount),
      status: String(r.status),
      reviewPublicId: r.review_public_id ? String(r.review_public_id) : null,
      reviewRating: r.review_rating === null || r.review_rating === undefined ? null : Number(r.review_rating),
      reviewComment: r.review_comment ? String(r.review_comment) : null,
      reviewReply: r.review_reply ? String(r.review_reply) : null,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    })));
  },
);

/** PATCH /api/v1/products/orders/:publicId/status — évolution du statut par le vendeur. */
productsRouter.patch(
  '/orders/:publicId/status',
  authenticate,
  requirePermission('sale.record', 'sale.view_all'),
  validate(orderStatusSchema),
  async (req, res) => {
    const auth = req.auth!;
    const order = await queryOne<{ id: number; seller_user_id: number; status: string }>(
      'SELECT id, seller_user_id, status FROM product_orders WHERE public_id = ?',
      [req.params.publicId],
    );
    if (!order) throw AppError.notFound('Commande introuvable');
    if (order.seller_user_id !== auth.id && !auth.permissions.has('sale.view_all')) {
      throw AppError.forbidden('Cette commande appartient à un autre vendeur');
    }
    const body = req.body as z.infer<typeof orderStatusSchema>;
    await query('UPDATE product_orders SET status = ? WHERE id = ?', [body.status, order.id]);
    await audit({ actorId: auth.id, actorLabel: auth.publicId, action: 'product_order.status_changed', entityType: 'product_order', entityId: req.params.publicId, context: { from: order.status, to: body.status } });
    ok(res, { publicId: req.params.publicId, status: body.status });
  },
);

/** POST /api/v1/products/:publicId/orders — création d'une commande par le client. */
productsRouter.post(
  '/:publicId/orders',
  authenticate,
  validate(orderSchema),
  async (req, res) => {
    const auth = req.auth!;
    const product = await queryOne<{ id: number; owner_user_id: number; name: string; status: string; price_fcfa: number; category_id: number | null }>(
      'SELECT id, owner_user_id, name, status, price_fcfa, category_id FROM products WHERE public_id = ?',
      [req.params.publicId],
    );
    if (!product) throw AppError.notFound('Publication introuvable');
    if (product.status !== 'published') throw AppError.invalidTransition('Une commande ne peut être passée que sur une publication approuvée');
    const body = req.body as z.infer<typeof orderSchema>;
    const quantity = body.quantity;
    const unitPrice = Number(product.price_fcfa);
    const total = unitPrice * quantity;
    // Taux de commission applicable : paramètre global par défaut (5 % minimum).
    const ratePctSetting = await (async () => {
      const row = await queryOne<{ value: string }>("SELECT value FROM settings WHERE `key` = 'commission_rate_pct'");
      const n = row ? Number(row.value) : 5;
      return Number.isFinite(n) && n >= 5 ? n : 5;
    })();
    const commissionBp = Math.round(ratePctSetting * 100);
    const commissionAmount = Math.floor((total * commissionBp) / 10000);
    const netSeller = total - commissionAmount;
    const orderPublicId = await ensureUnique('product_orders', 'ORD');
    await query(
      `INSERT INTO product_orders
        (public_id, product_id, product_name, seller_user_id, buyer_user_id, quantity, unit_price,
         total_amount, commission_rate_bp, commission_amount, net_seller_amount, buyer_phone, preference, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'received')`,
      [
        orderPublicId, product.id, product.name, product.owner_user_id, auth.id, quantity,
        unitPrice, total, commissionBp, commissionAmount, netSeller, body.phone, body.preference ?? null,
      ],
    );
    // Notification au vendeur.
    try {
      await notify({ userId: product.owner_user_id, event: 'product.order_received', title: 'Nouvelle commande', body: `Commande ${orderPublicId} pour « ${product.name} » (${quantity} unité(s)).`, channel: 'in_app' });
    } catch { /* notification non bloquante */ }
    // Notification au client (confirmation).
    try {
      await notify({ userId: auth.id, event: 'product.order_created', title: 'Commande enregistrée', body: `Votre commande ${orderPublicId} pour « ${product.name} » a bien été transmise au vendeur.`, channel: 'in_app' });
    } catch { /* notification non bloquante */ }
    // Notification informative au responsable financier (suivi des commissions).
    try {
      await notifyRoles(['finance_validator'], { event: 'product.order_created', title: 'Nouvelle commande commerciale', body: `Commande ${orderPublicId} — « ${product.name} » — ${total} FCFA. Commission à suivre.`, channel: 'in_app' });
    } catch { /* notification non bloquante */ }
    await audit({ actorId: auth.id, actorLabel: auth.publicId, action: 'product_order.created', entityType: 'product_order', entityId: orderPublicId, context: { product: product.name, quantity, total } });
    ok(res, { publicId: orderPublicId, status: 'received', totalAmountFcfa: total, commissionRatePct: ratePctSetting, commissionAmountFcfa: commissionAmount, netSellerFcfa: netSeller }, undefined, 201);
  },
);

/** GET /api/v1/products/reviews — avis reçus par le vendeur (ou tous pour finance/admin). */
productsRouter.get(
  '/reviews',
  authenticate,
  requirePermission('sale.view_own', 'sale.view_all'),
  async (req, res) => {
    const auth = req.auth!;
    const canSeeAll = auth.permissions.has('sale.view_all');
    const rows = await query<Record<string, unknown>[]>(
      `SELECT r.public_id, r.product_id, r.rating, r.comment, r.vendor_reply, r.replied_at, r.status, r.created_at,
              p.public_id AS product_public_id, p.name AS product_name,
              b.public_id AS buyer_public_id,
              COALESCE(b.business_name, TRIM(CONCAT(COALESCE(b.first_name, ''), ' ', COALESCE(b.last_name, '')))) AS buyer_name
       FROM product_reviews r
       JOIN products p ON p.id = r.product_id
       JOIN users b ON b.id = r.buyer_user_id
       ${canSeeAll ? '' : 'WHERE r.seller_user_id = ?'}
       ORDER BY r.created_at DESC, r.id DESC
       LIMIT 300`,
      canSeeAll ? [] : [auth.id],
    );
    ok(res, rows.map((r) => ({
      publicId: String(r.public_id),
      productPublicId: String(r.product_public_id),
      productName: String(r.product_name),
      buyerPublicId: String(r.buyer_public_id),
      buyerName: String(r.buyer_name ?? 'Client'),
      rating: Number(r.rating),
      comment: r.comment ? String(r.comment) : '',
      vendorReply: r.vendor_reply ? String(r.vendor_reply) : null,
      repliedAt: r.replied_at ?? null,
      status: String(r.status),
      createdAt: r.created_at,
    })));
  },
);

/** POST /api/v1/products/reviews/:publicId/reply — réponse du vendeur à un avis. */
productsRouter.post(
  '/reviews/:publicId/reply',
  authenticate,
  requirePermission('sale.record', 'sale.view_all'),
  validate(reviewReplySchema),
  async (req, res) => {
    const auth = req.auth!;
    const review = await queryOne<{ id: number; seller_user_id: number }>(
      'SELECT id, seller_user_id FROM product_reviews WHERE public_id = ?',
      [req.params.publicId],
    );
    if (!review) throw AppError.notFound('Avis introuvable');
    if (review.seller_user_id !== auth.id && !auth.permissions.has('sale.view_all')) {
      throw AppError.forbidden('Cet avis concerne un autre vendeur');
    }
    const body = req.body as z.infer<typeof reviewReplySchema>;
    await query('UPDATE product_reviews SET vendor_reply = ?, replied_at = NOW() WHERE id = ?', [body.reply, review.id]);
    ok(res, { publicId: req.params.publicId, replied: true });
  },
);

/** GET /api/v1/products/reviews/mine — avis publiés par le client connecté. */
productsRouter.get(
  '/reviews/mine',
  authenticate,
  async (req, res) => {
    const auth = req.auth!;
    const rows = await query<Record<string, unknown>[]>(
      `SELECT r.public_id, r.rating, r.comment, r.vendor_reply, r.replied_at, r.status, r.created_at, r.updated_at,
              p.public_id AS product_public_id, p.name AS product_name, p.image_url AS product_image_url,
              s.public_id AS seller_public_id, s.avatar_url AS seller_avatar_url,
              COALESCE(s.business_name, TRIM(CONCAT(COALESCE(s.first_name, ''), ' ', COALESCE(s.last_name, '')))) AS seller_name,
              o.public_id AS order_public_id, o.quantity AS order_quantity, o.status AS order_status,
              o.updated_at AS order_updated_at
       FROM product_reviews r
       JOIN products p ON p.id = r.product_id
       JOIN users s ON s.id = r.seller_user_id
       LEFT JOIN product_orders o ON o.id = r.order_id
       WHERE r.buyer_user_id = ?
       ORDER BY r.created_at DESC, r.id DESC
       LIMIT 300`,
      [auth.id],
    );
    ok(res, rows.map((r) => ({
      publicId: String(r.public_id),
      productPublicId: String(r.product_public_id),
      productName: String(r.product_name),
      productImageUrl: r.product_image_url ? String(r.product_image_url) : null,
      sellerPublicId: String(r.seller_public_id),
      sellerAvatarUrl: r.seller_avatar_url ? `/api/v1/users/${r.seller_public_id}/avatar` : null,
      sellerName: String(r.seller_name ?? 'Vendeur ALL BUSINESS'),
      orderPublicId: r.order_public_id ? String(r.order_public_id) : null,
      orderQuantity: r.order_quantity === null || r.order_quantity === undefined ? null : Number(r.order_quantity),
      orderStatus: r.order_status ? String(r.order_status) : null,
      receivedAt: r.order_updated_at ?? null,
      rating: Number(r.rating),
      comment: r.comment ? String(r.comment) : '',
      vendorReply: r.vendor_reply ? String(r.vendor_reply) : null,
      repliedAt: r.replied_at ?? null,
      status: String(r.status),
      createdAt: r.created_at,
      updatedAt: r.updated_at ?? null,
    })));
  },
);

/** PATCH /api/v1/products/reviews/:publicId — modification par l'auteur. */
productsRouter.patch(
  '/reviews/:publicId',
  authenticate,
  validate(reviewUpdateSchema),
  async (req, res) => {
    const auth = req.auth!;
    const review = await queryOne<{ id: number; buyer_user_id: number; vendor_reply: string | null }>(
      'SELECT id, buyer_user_id, vendor_reply FROM product_reviews WHERE public_id = ?',
      [req.params.publicId],
    );
    if (!review) throw AppError.notFound('Avis introuvable');
    if (review.buyer_user_id !== auth.id && !auth.permissions.has('product.review')) {
      throw AppError.forbidden('Cet avis ne vous appartient pas');
    }
    const body = req.body as z.infer<typeof reviewUpdateSchema>;
    const fields: string[] = [];
    const params: unknown[] = [];
    if (body.rating !== undefined) { fields.push('rating = ?'); params.push(body.rating); }
    if (body.comment !== undefined) { fields.push('comment = ?'); params.push(body.comment.trim() || null); }
    if (fields.length === 0) {
      ok(res, { publicId: req.params.publicId, updated: false });
      return;
    }
    params.push(review.id);
    await query(`UPDATE product_reviews SET ${fields.join(', ')} WHERE id = ?`, params);
    await audit({ actorId: auth.id, actorLabel: auth.publicId, action: 'product_review.updated', entityType: 'product_review', entityId: req.params.publicId, context: { rating: body.rating, hasComment: body.comment !== undefined } });
    ok(res, { publicId: req.params.publicId, updated: true });
  },
);

/** DELETE /api/v1/products/reviews/:publicId — suppression par l'auteur (ou modération). */
productsRouter.delete(
  '/reviews/:publicId',
  authenticate,
  async (req, res) => {
    const auth = req.auth!;
    const review = await queryOne<{ id: number; buyer_user_id: number; seller_user_id: number }>(
      'SELECT id, buyer_user_id, seller_user_id FROM product_reviews WHERE public_id = ?',
      [req.params.publicId],
    );
    if (!review) throw AppError.notFound('Avis introuvable');
    const canModerate = auth.permissions.has('product.review') || auth.permissions.has('product.view_all');
    if (review.buyer_user_id !== auth.id && !canModerate) {
      throw AppError.forbidden('Cet avis ne vous appartient pas');
    }
    await query('DELETE FROM product_reviews WHERE id = ?', [review.id]);
    await audit({ actorId: auth.id, actorLabel: auth.publicId, action: 'product_review.deleted', entityType: 'product_review', entityId: req.params.publicId });
    ok(res, { publicId: req.params.publicId, deleted: true });
  },
);

/** GET /api/v1/products/:publicId/reviews — avis publics d'une publication. */
productsRouter.get(
  '/:publicId/reviews',
  async (req, res) => {
    const product = await queryOne<{ id: number }>('SELECT id FROM products WHERE public_id = ?', [req.params.publicId]);
    if (!product) throw AppError.notFound('Publication introuvable');
    const rows = await query<Record<string, unknown>[]>(
      `SELECT r.public_id, r.rating, r.comment, r.vendor_reply, r.replied_at, r.created_at,
              b.public_id AS buyer_public_id,
              COALESCE(b.business_name, TRIM(CONCAT(COALESCE(b.first_name, ''), ' ', COALESCE(b.last_name, '')))) AS buyer_name
       FROM product_reviews r JOIN users b ON b.id = r.buyer_user_id
       WHERE r.product_id = ? AND r.status = 'published'
       ORDER BY r.created_at DESC LIMIT 100`,
      [product.id],
    );
    ok(res, rows.map((r) => ({
      publicId: String(r.public_id),
      buyerName: String(r.buyer_name ?? 'Client'),
      rating: Number(r.rating),
      comment: r.comment ? String(r.comment) : '',
      vendorReply: r.vendor_reply ? String(r.vendor_reply) : null,
      repliedAt: r.replied_at ?? null,
      createdAt: r.created_at,
    })));
  },
);

/** POST /api/v1/products/:publicId/reviews — publication d'un avis par un client (achat vérifié). */
productsRouter.post(
  '/:publicId/reviews',
  authenticate,
  validate(productReviewSchema),
  async (req, res) => {
    const auth = req.auth!;
    const product = await queryOne<{ id: number; owner_user_id: number; name: string }>(
      'SELECT id, owner_user_id, name FROM products WHERE public_id = ? AND status = "published"',
      [req.params.publicId],
    );
    if (!product) throw AppError.notFound('Publication introuvable');
    // Achat vérifié : au moins une commande terminée pour ce produit par ce client.
    const completedOrder = await queryOne<{ id: number }>(
      "SELECT id FROM product_orders WHERE product_id = ? AND buyer_user_id = ? AND status = 'completed' ORDER BY id DESC LIMIT 1",
      [product.id, auth.id],
    );
    if (!completedOrder) throw AppError.forbidden('Un avis ne peut être publié qu\'après un achat réel et une commande terminée');
    // Empêcher les avis multiples pour une même commande.
    const existing = await queryOne<{ id: number }>(
      'SELECT id FROM product_reviews WHERE product_id = ? AND buyer_user_id = ? AND order_id = ?',
      [product.id, auth.id, completedOrder.id],
    );
    if (existing) throw AppError.conflict('Un avis a déjà été publié pour cette commande');
    const body = req.body as z.infer<typeof productReviewSchema>;
    const publicId = await ensureUnique('product_reviews', 'REV');
    await query(
      `INSERT INTO product_reviews (public_id, product_id, seller_user_id, buyer_user_id, order_id, rating, comment, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'published')`,
      [publicId, product.id, product.owner_user_id, auth.id, completedOrder.id, body.rating, body.comment ?? null],
    );
    await notify({ userId: product.owner_user_id, event: 'product.review_received', title: 'Nouvel avis client', body: `Un avis de ${body.rating} étoile(s) a été publié sur « ${product.name} ».` , channel: 'in_app' });
    ok(res, { publicId, status: 'published' }, undefined, 201);
  },
);

/** POST /api/v1/products/commissions/payments — déclaration de paiement de commission par le vendeur. */
productsRouter.post(
  '/commissions/payments',
  authenticate,
  validate(commissionPaymentSchema),
  async (req, res) => {
    const auth = req.auth!;
    const body = req.body as z.infer<typeof commissionPaymentSchema>;
    const publicId = await ensureUnique('payments', 'PAY');
    let proofId: number | null = null;
    if (body.proofFileId) {
      const f = await queryOne<{ id: number }>('SELECT id FROM stored_files WHERE public_id = ?', [body.proofFileId]);
      proofId = f?.id ?? null;
    }
    await query(
      `INSERT INTO payments (public_id, mission_id, schedule_id, payer_user_id, beneficiary, beneficiary_user_id,
         amount, method, external_reference, status, proof_file_id, registered_by)
       VALUES (?, NULL, NULL, ?, 'platform', NULL, ?, ?, ?, 'pending', ?, ?)`,
      [publicId, auth.id, body.amount, body.method, body.externalReference ?? null, proofId, auth.id],
    );
    await audit({ actorId: auth.id, actorLabel: auth.publicId, action: 'commission_payment.declared', entityType: 'payment', entityId: publicId, context: { amount: body.amount, method: body.method } });
    ok(res, { publicId, status: 'pending' }, undefined, 201);
  },
);

/** GET /api/v1/products/:publicId/contact — coordonnées du vendeur d'une annonce publiée. */
productsRouter.get('/:publicId/contact', authenticate, async (req, res) => {
  const row = await queryOne<{
    owner_public_id: string;
    owner_first_name: string | null;
    owner_last_name: string | null;
    owner_business_name: string | null;
    email: string | null;
    phone: string | null;
    status: string;
  }>(
    `SELECT u.public_id AS owner_public_id, u.first_name AS owner_first_name, u.last_name AS owner_last_name,
            u.business_name AS owner_business_name, u.email, u.phone, p.status
     FROM products p JOIN users u ON u.id = p.owner_user_id
     WHERE p.public_id = ?`,
    [req.params.publicId],
  );
  if (!row || row.status !== 'published') throw AppError.notFound('Annonce publiée introuvable');
  const name = row.owner_business_name || `${row.owner_first_name ?? ''} ${row.owner_last_name ?? ''}`.trim() || 'Vendeur ALL BUSINESS';
  ok(res, {
    publicId: row.owner_public_id,
    name,
    email: row.email,
    phone: row.phone,
    whatsapp: row.phone ? row.phone.replace(/[^0-9+]/g, '') : null,
  });
});

/** GET /api/v1/products — catalogue des publications (tous les comptes connectés) */
productsRouter.get(
  '/',
  authenticate,
  validate(listQuerySchema, 'query'),
  async (req, res) => {
    const { q, mine, status } = (req as unknown as { validatedQuery: z.infer<typeof listQuerySchema> })
      .validatedQuery;
    const auth = req.auth!;

    const where: string[] = [];
    const params: unknown[] = [];

    if (mine === '1') {
      where.push('p.owner_user_id = ?');
      params.push(auth.id);
    } else if (status) {
      // File de vérification : réservée aux détenteurs du droit product.review.
      if (!auth.permissions.has('product.review') && !auth.permissions.has('product.view_all')) {
        throw AppError.forbidden('La consultation des publications par statut est réservée à la vérification');
      }
      where.push('p.status = ?');
      params.push(status);
    } else {
      // Public : uniquement les publications APPROUVÉES (jamais un brouillon d'autrui
      // ni une publication en attente de validation).
      where.push("p.status = 'published'");
    }
    if (q) {
      where.push('(p.name LIKE ? OR p.description LIKE ?)');
      params.push(LIKE(q), LIKE(q));
    }

    const rows = await query<Record<string, unknown>[]>(
      `SELECT ${SELECT_COLUMNS}
       FROM products p JOIN users u ON u.id = p.owner_user_id
       LEFT JOIN product_categories sc ON sc.id = p.category_id
       LEFT JOIN product_categories pc ON pc.id = sc.parent_id
       WHERE ${where.join(' AND ')}
       ORDER BY p.created_at DESC, p.id DESC
       LIMIT 200`,
      params,
    );
    ok(res, rows.map(mapProduct));
  },
);

/** POST /api/v1/products/image — téléversement du visuel d'une annonce (vendeur). */
productsRouter.post(
  '/image',
  authenticate,
  requirePermission('product.manage_own'),
  productImageUpload.single('file'),
  async (req, res) => {
    const auth = req.auth!;
    if (auth.accountType !== 'vendeur') {
      throw AppError.forbidden('Le téléversement de visuels est réservé aux comptes vendeurs');
    }
    const file = (req as unknown as {
      file?: { originalname: string; filename: string; mimetype: string; size: number };
    }).file;
    if (!file) throw AppError.badRequest('Aucun fichier fourni (champ « file »)');
    const filePublicId = await registerUploadedFile(auth.id, 'other', file);
    ok(res, { imageUrl: `${PRODUCT_IMAGE_PREFIX}${filePublicId}` }, undefined, 201);
  },
);

/** POST /api/v1/products — dépôt d'une publication (vendeur uniquement, → validation) */
productsRouter.post(
  '/',
  authenticate,
  requirePermission('product.manage_own', 'product.review'),
  validate(productSchema),
  async (req, res) => {
    const auth = req.auth!;
    const isReviewer = auth.permissions.has('product.review');
    if (auth.accountType !== 'vendeur' && !isReviewer) {
      throw AppError.forbidden('La publication de produits est réservée aux comptes vendeurs');
    }
    const body = req.body as z.infer<typeof productSchema>;

    // L'administrateur peut publier pour le compte d'un vendeur identifié.
    let ownerId = auth.id;
    if (isReviewer && body.ownerPublicId) {
      const owner = await queryOne<{ id: number }>(
        'SELECT id FROM users WHERE public_id = ?',
        [body.ownerPublicId],
      );
      if (!owner) throw AppError.validation('Vendeur introuvable');
      ownerId = owner.id;
    }
    // Une publication déposée par l'administrateur est publiée immédiatement.
    // Un vendeur peut enregistrer un brouillon (draft) ou soumettre pour validation.
    const initialStatus = isReviewer ? 'published' : body.draft ? 'draft' : 'pending_review';
    const publicId = await ensureUnique('products', 'P');

    // La sous-catégorie annoncée doit exister dans le catalogue (secteur ou sous-catégorie).
    if (body.categoryId) {
      const exists = await queryOne<{ id: number }>(
        'SELECT id FROM product_categories WHERE id = ?',
        [body.categoryId],
      );
      if (!exists) throw AppError.validation('La sous-catégorie sélectionnée n’existe pas dans le catalogue');
    }

    // Un vendeur dépose : la publication part en validation. L'administrateur publie
    // directement pour le vendeur concerné.
    await query(
      `INSERT INTO products
        (public_id, owner_user_id, category_id, name, brand, description, image_url, gallery,
         price_fcfa, promo_price_fcfa, stock_quantity, low_stock_threshold, availability,
         delivery_mode, delivery_details, ownership, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        publicId,
        ownerId,
        body.categoryId ?? null,
        body.name,
        body.brand?.trim() || null,
        body.description,
        body.imageUrl || null,
        JSON.stringify(body.gallery ?? []),
        body.priceFcfa,
        body.promoPriceFcfa ?? null,
        body.stockQuantity ?? 0,
        body.lowStockThreshold ?? 5,
        body.availability ?? 'in_stock',
        body.deliveryMode ?? null,
        body.deliveryDetails?.trim() || null,
        body.ownership,
        initialStatus,
      ],
    );

    await audit({
      actorId: auth.id,
      actorLabel: auth.publicId,
      action: isReviewer ? 'product.created_by_admin' : 'product.submitted',
      entityType: 'product',
      entityId: publicId,
      context: {
        name: body.name,
        priceFcfa: body.priceFcfa,
        promoPriceFcfa: body.promoPriceFcfa ?? null,
        ownership: body.ownership,
        categoryId: body.categoryId ?? null,
        status: initialStatus,
      },
    });
    ok(res, { publicId, status: initialStatus }, undefined, 201);
  },
);

/** POST /api/v1/products/:publicId/review — décision de l'administrateur principal */
productsRouter.post(
  '/:publicId/review',
  authenticate,
  requirePermission('product.review'),
  validate(reviewSchema),
  async (req, res) => {
    const auth = req.auth!;
    const body = req.body as z.infer<typeof reviewSchema>;
    const product = await queryOne<{ id: number; status: string; name: string; owner_user_id: number }>(
      'SELECT id, status, name, owner_user_id FROM products WHERE public_id = ?',
      [req.params.publicId],
    );
    if (!product) throw AppError.notFound('Produit introuvable');
    if (product.status !== 'pending_review') {
      throw AppError.conflict('Cette publication n’est pas en attente de validation');
    }
    if (body.action === 'reject' && !body.reason?.trim()) {
      throw AppError.validation('Un motif est obligatoire pour rejeter une publication');
    }

    const nextStatus = body.action === 'approve' ? 'published' : 'rejected';
    await query(
      'UPDATE products SET status = ?, review_reason = ?, reviewed_at = NOW() WHERE id = ?',
      [nextStatus, body.reason?.trim() || null, product.id],
    );
    await audit({
      actorId: auth.id,
      actorLabel: auth.publicId,
      action: body.action === 'approve' ? 'product.approved' : 'product.rejected',
      entityType: 'product',
      entityId: req.params.publicId,
      reason: body.reason ?? null,
      context: { name: product.name },
    });
    await notify({
      userId: product.owner_user_id,
      event: body.action === 'approve' ? 'product.approved' : 'product.rejected',
      title: body.action === 'approve' ? 'Publication approuvée' : 'Publication rejetée',
      body:
        body.action === 'approve'
          ? `Votre annonce « ${product.name} » est désormais visible par les clients.`
          : `Votre annonce « ${product.name} » a été rejetée. Motif : ${body.reason?.trim()}`,
      channel: 'in_app',
    });
    ok(res, { publicId: req.params.publicId, status: nextStatus, reviewReason: body.reason ?? null });
  },
);

/** PUT /api/v1/products/:publicId — modification d'une de ses publications */
productsRouter.put(
  '/:publicId',
  authenticate,
  requirePermission('product.manage_own', 'product.view_all'),
  validate(productSchema),
  async (req, res) => {
    const auth = req.auth!;
    const product = await queryOne<{
      id: number;
      owner_user_id: number;
      status: string;
      name: string;
      price_fcfa: number;
      stock_quantity: number;
    }>(
      'SELECT id, owner_user_id, status, name, price_fcfa, stock_quantity FROM products WHERE public_id = ?',
      [req.params.publicId],
    );
    if (!product) throw AppError.notFound('Produit introuvable');
    if (product.owner_user_id !== auth.id && !auth.permissions.has('product.view_all') && !auth.permissions.has('product.review')) {
      throw AppError.forbidden('Cette publication appartient à un autre vendeur');
    }

    const body = req.body as z.infer<typeof productSchema>;
    if (body.categoryId) {
      const exists = await queryOne<{ id: number }>(
        'SELECT id FROM product_categories WHERE id = ?',
        [body.categoryId],
      );
      if (!exists) throw AppError.validation('La sous-catégorie sélectionnée n’existe pas dans le catalogue');
    }
    // Modification par le PROPRIÉTAIRE (vendeur) : brouillon conservé en brouillon,
    // soumission renvoyée en vérification. Modification administrative : conservée.
    const nextStatus =
      product.owner_user_id === auth.id
        ? body.draft ? 'draft' : 'pending_review'
        : product.status;
    await query(
      `UPDATE products SET name = ?, brand = ?, description = ?, image_url = ?, gallery = ?,
         price_fcfa = ?, promo_price_fcfa = ?, stock_quantity = ?, low_stock_threshold = ?,
         availability = ?, delivery_mode = ?, delivery_details = ?, ownership = ?, category_id = ?,
         status = ? WHERE id = ?`,
      [
        body.name,
        body.brand?.trim() || null,
        body.description,
        body.imageUrl || null,
        JSON.stringify(body.gallery ?? []),
        body.priceFcfa,
        body.promoPriceFcfa ?? null,
        body.stockQuantity ?? 0,
        body.lowStockThreshold ?? 5,
        body.availability ?? 'in_stock',
        body.deliveryMode ?? null,
        body.deliveryDetails?.trim() || null,
        body.ownership,
        body.categoryId ?? null,
        nextStatus,
        product.id,
      ],
    );
    await audit({
      actorId: auth.id,
      actorLabel: auth.publicId,
      action: 'product.updated',
      entityType: 'product',
      entityId: req.params.publicId,
      context: {
        name: body.name || product.name,
        priceBefore: product.price_fcfa,
        priceAfter: body.priceFcfa,
        stockBefore: product.stock_quantity,
        stockAfter: body.stockQuantity ?? 0,
      },
    });
    ok(res, { updated: true });
  },
);

/** DELETE /api/v1/products/:publicId — retrait d'une de ses publications (tracé) */
productsRouter.delete(
  '/:publicId',
  authenticate,
  requirePermission('product.manage_own', 'product.view_all', 'product.review'),
  async (req, res) => {
    const auth = req.auth!;
    if (auth.permissions.has('product.review')) {
      const admin = await queryOne<{ password_hash: string }>('SELECT password_hash FROM users WHERE id = ?', [auth.id]);
      const password = String((req.body as { password?: string })?.password ?? '');
      if (!admin || !(await verifyPassword(password, admin.password_hash))) {
        throw AppError.forbidden('Mot de passe administrateur incorrect');
      }
    }
    const product = await queryOne<{ id: number; owner_user_id: number; name: string }>(
      'SELECT id, owner_user_id, name FROM products WHERE public_id = ?',
      [req.params.publicId],
    );
    if (!product) throw AppError.notFound('Produit introuvable');
    if (product.owner_user_id !== auth.id && !auth.permissions.has('product.view_all') && !auth.permissions.has('product.review')) {
      throw AppError.forbidden('Cette publication appartient à un autre vendeur');
    }

    // Suppression logique : une copie complète part en corbeille 30 jours, où
    // l'administrateur peut la consulter et la restaurer.
    const snapshot = await queryOne<Record<string, unknown>>('SELECT * FROM products WHERE id = ?', [product.id]);
    if (snapshot) {
      await moveToTrash({
        table: 'products',
        entityType: 'product',
        entityId: req.params.publicId,
        label: `Publication « ${product.name} »`,
        row: snapshot,
        actorId: auth.id,
      });
    }
    await query('DELETE FROM products WHERE id = ?', [product.id]);
    await audit({
      actorId: auth.id,
      actorLabel: auth.publicId,
      action: 'product.deleted',
      entityType: 'product',
      entityId: req.params.publicId,
      context: { name: product.name },
    });
    ok(res, { deleted: true });
  },
);
