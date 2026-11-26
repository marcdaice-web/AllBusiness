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
import { query, queryOne } from '../../config/database.js';
import { audit } from '../../common/utils/audit.js';
import { notify } from '../../common/utils/notifications.js';
import { ensureUnique } from '../../common/utils/reference-generator.js';
import { registerUploadedFile } from '../kyc/kyc.service.js';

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

const productSchema = z
  .object({
    name: z.string().trim().min(2, 'Le nom du produit est requis (2 caractères minimum)').max(120),
    description: z.string().trim().min(2, 'La description est requise (2 caractères minimum)').max(1000),
    imageUrl: imageUrlSchema,
    priceFcfa: z
      .number({ invalid_type_error: 'Le prix doit être un nombre en FCFA' })
      .int('Le prix est exprimé en FCFA entiers')
      .min(0, 'Le prix ne peut pas être négatif')
      .max(1_000_000_000),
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
  })
  .superRefine((value, ctx) => {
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

const LIKE = (raw: string): string => `%${raw.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

const SELECT_COLUMNS = `
  p.public_id, p.name, p.description, p.image_url, p.price_fcfa, p.promo_price_fcfa,
  p.ownership, p.status, p.review_reason, p.reviewed_at, p.created_at, p.updated_at,
  p.category_id, sc.name AS category_name,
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
  const rows = await query<Record<string, unknown>[]>(
    `SELECT ${SELECT_COLUMNS}
     FROM products p JOIN users u ON u.id = p.owner_user_id
     LEFT JOIN service_categories sc ON sc.id = p.category_id
     WHERE ${where.join(' AND ')}
     ORDER BY p.updated_at DESC, p.id DESC
     LIMIT 60`,
    params,
  );
  ok(res, rows.map(mapProduct));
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
              p.public_id AS product_public_id, p.image_url AS product_image_url
       FROM product_sales s
       JOIN users u ON u.id = s.seller_user_id
       LEFT JOIN products p ON p.id = s.product_id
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
        status: String(r.status),
        soldAt: r.sold_at,
      })),
    );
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
    if (product.owner_user_id !== auth.id && !auth.permissions.has('product.view_all')) {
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
       LEFT JOIN service_categories sc ON sc.id = p.category_id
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
  requirePermission('product.manage_own'),
  validate(productSchema),
  async (req, res) => {
    const auth = req.auth!;
    if (auth.accountType !== 'vendeur') {
      throw AppError.forbidden('La publication de produits est réservée aux comptes vendeurs');
    }
    const body = req.body as z.infer<typeof productSchema>;
    const publicId = await ensureUnique('products', 'P');

    // La sous-catégorie annoncée doit exister dans le catalogue (secteur ou sous-catégorie).
    if (body.categoryId) {
      const exists = await queryOne<{ id: number }>(
        'SELECT id FROM service_categories WHERE id = ?',
        [body.categoryId],
      );
      if (!exists) throw AppError.validation('La sous-catégorie sélectionnée n’existe pas dans le catalogue');
    }

    // Toute publication part SEULEMENT en attente de validation administrative.
    await query(
      `INSERT INTO products
        (public_id, owner_user_id, category_id, name, description, image_url, price_fcfa,
         promo_price_fcfa, ownership, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending_review')`,
      [
        publicId,
        auth.id,
        body.categoryId ?? null,
        body.name,
        body.description,
        body.imageUrl || null,
        body.priceFcfa,
        body.promoPriceFcfa ?? null,
        body.ownership,
      ],
    );

    await audit({
      actorId: auth.id,
      actorLabel: auth.publicId,
      action: 'product.submitted',
      entityType: 'product',
      entityId: publicId,
      context: {
        name: body.name,
        priceFcfa: body.priceFcfa,
        promoPriceFcfa: body.promoPriceFcfa ?? null,
        ownership: body.ownership,
        categoryId: body.categoryId ?? null,
        status: 'pending_review',
      },
    });
    ok(res, { publicId, status: 'pending_review' }, undefined, 201);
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
    const product = await queryOne<{ id: number; owner_user_id: number; status: string }>(
      'SELECT id, owner_user_id, status FROM products WHERE public_id = ?',
      [req.params.publicId],
    );
    if (!product) throw AppError.notFound('Produit introuvable');
    if (product.owner_user_id !== auth.id && !auth.permissions.has('product.view_all')) {
      throw AppError.forbidden('Cette publication appartient à un autre vendeur');
    }

    const body = req.body as z.infer<typeof productSchema>;
    if (body.categoryId) {
      const exists = await queryOne<{ id: number }>(
        'SELECT id FROM service_categories WHERE id = ?',
        [body.categoryId],
      );
      if (!exists) throw AppError.validation('La sous-catégorie sélectionnée n’existe pas dans le catalogue');
    }
    // Modification par le PROPRIÉTAIRE (vendeur) : la publication repasse en vérification.
    // Modification par la VÉRIFICATION/administration : conservée en l'état.
    const nextStatus =
      product.owner_user_id === auth.id ? 'pending_review' : product.status;
    await query(
      `UPDATE products SET name = ?, description = ?, image_url = ?, price_fcfa = ?,
         promo_price_fcfa = ?, ownership = ?, category_id = ?, status = ? WHERE id = ?`,
      [
        body.name,
        body.description,
        body.imageUrl || null,
        body.priceFcfa,
        body.promoPriceFcfa ?? null,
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
    });
    ok(res, { updated: true });
  },
);

/** DELETE /api/v1/products/:publicId — retrait d'une de ses publications (tracé) */
productsRouter.delete(
  '/:publicId',
  authenticate,
  requirePermission('product.manage_own', 'product.view_all'),
  async (req, res) => {
    const auth = req.auth!;
    const product = await queryOne<{ id: number; owner_user_id: number; name: string }>(
      'SELECT id, owner_user_id, name FROM products WHERE public_id = ?',
      [req.params.publicId],
    );
    if (!product) throw AppError.notFound('Produit introuvable');
    if (product.owner_user_id !== auth.id && !auth.permissions.has('product.view_all')) {
      throw AppError.forbidden('Cette publication appartient à un autre vendeur');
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
