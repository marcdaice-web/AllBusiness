import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../common/middlewares/authenticate.middleware.js';
import { requirePermission } from '../../common/middlewares/authorize.middleware.js';
import { validate } from '../../common/middlewares/validate.middleware.js';
import { ok } from '../../common/http.js';
import { AppError } from '../../common/errors/app-error.js';
import { execute, query, queryOne } from '../../config/database.js';
import { verifyPassword } from '../../common/utils/security.js';
import { audit } from '../../common/utils/audit.js';

const categorySchema = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().max(500).optional(),
  parentId: z.number().int().positive().nullable().optional(),
  status: z.enum(['active', 'inactive']).optional(),
});

export const catalogRouter = Router();

/** GET /api/v1/categories — arborescence publique des secteurs (§7.1) */
catalogRouter.get('/', async (_req, res) => {
  const rows = await query<{
    id: number;
    parent_id: number | null;
    name: string;
    slug: string;
    description: string | null;
    status: string;
  }[]>('SELECT id, parent_id, name, slug, description, status FROM service_categories ORDER BY parent_id IS NOT NULL, parent_id, name');

  const byId = new Map<number, Record<string, unknown>>();
  for (const r of rows) {
    byId.set(r.id, {
      id: r.id,
      name: r.name,
      slug: r.slug,
      description: r.description,
      status: r.status,
      children: [],
    });
  }
  const roots: Record<string, unknown>[] = [];
  for (const r of rows) {
    const node = byId.get(r.id)!;
    if (r.parent_id && byId.has(r.parent_id)) {
      (byId.get(r.parent_id)!.children as Record<string, unknown>[]).push(node);
    } else {
      roots.push(node);
    }
  }
  ok(res, roots);
});

/** POST /api/v1/categories — création (§7.1 : administrable sans modification du code) */
catalogRouter.post(
  '/',
  authenticate,
  requirePermission('catalog.admin'),
  validate(categorySchema),
  async (req, res) => {
    const { name, description, parentId, status } = req.body;
    const slug = name
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 140);

    const existing = await queryOne('SELECT 1 AS x FROM service_categories WHERE slug = ?', [slug]);
    if (existing) throw AppError.conflict('Un secteur similaire existe déjà');

    if (parentId) {
      const parent = await queryOne<{ id: number }>(
        'SELECT id FROM service_categories WHERE id = ?',
        [parentId],
      );
      if (!parent) throw AppError.badRequest('Secteur parent introuvable');
    }

    const result = await execute(null,
      `INSERT INTO service_categories (parent_id, name, slug, description, status)
       VALUES (?, ?, ?, ?, ?)`,
      [parentId ?? null, name, slug, description ?? null, status ?? 'active'],
    );

    await audit({
      actorId: req.auth!.id,
      actorLabel: req.auth!.publicId,
      action: 'catalog.create',
      entityType: 'service_category',
      entityId: slug,
    });
    ok(res, { id: result.insertId, slug }, undefined, 201);
  },
);

/** PATCH /api/v1/categories/:id — activation / désactivation / libellé */
catalogRouter.patch(
  '/:id',
  authenticate,
  requirePermission('catalog.admin'),
  validate(
    z.object({
      name: z.string().trim().min(2).max(120).optional(),
      status: z.enum(['active', 'inactive']).optional(),
      description: z.string().max(500).optional(),
    }),
  ),
  async (req, res) => {
    const id = Number(req.params.id);
    const before = await queryOne<{ name: string; status: string }>(
      'SELECT name, status FROM service_categories WHERE id = ?',
      [id],
    );
    if (!before) throw AppError.notFound('Secteur introuvable');

    const sets: string[] = [];
    const params: unknown[] = [];
    if (req.body.name) {
      sets.push('name = ?');
      params.push(req.body.name);
    }
    if (req.body.status) {
      sets.push('status = ?');
      params.push(req.body.status);
    }
    if (req.body.description !== undefined) {
      sets.push('description = ?');
      params.push(req.body.description);
    }
    params.push(id);
    await execute(null, `UPDATE service_categories SET ${sets.join(', ')} WHERE id = ?`, params);

    await audit({
      actorId: req.auth!.id,
      actorLabel: req.auth!.publicId,
      action: 'catalog.update',
      entityType: 'service_category',
      entityId: String(id),
      context: { previous: before, next: req.body },
    });
    ok(res, { id, updated: true });
  },
);


/** DELETE /api/v1/categories/:id — suppression d'un secteur (sans enfants ni usage). */
catalogRouter.delete(
  '/:id',
  authenticate,
  requirePermission('catalog.admin'),
  validate(z.object({ password: z.string().min(1).max(128) })),
  async (req, res) => {
    const admin = await queryOne<{ password_hash: string }>('SELECT password_hash FROM users WHERE id = ?', [req.auth!.id]);
    if (!admin || !(await verifyPassword(req.body.password, admin.password_hash))) {
      throw AppError.forbidden('Mot de passe administrateur incorrect');
    }
    const id = Number(req.params.id);
    const node = await queryOne<{ id: number; name: string }>(
      'SELECT id, name FROM service_categories WHERE id = ?',
      [id],
    );
    if (!node) throw AppError.notFound('Secteur introuvable');
    const child = await queryOne<{ id: number }>(
      'SELECT id FROM service_categories WHERE parent_id = ? LIMIT 1',
      [id],
    );
    if (child) throw AppError.badRequest('Supprimez d’abord les sous-secteurs associés.');
    try {
      await execute(null, 'DELETE FROM service_categories WHERE id = ?', [id]);
    } catch (err) {
      throw AppError.badRequest('Ce secteur est utilisé et ne peut pas être supprimé.');
    }
    await audit({
      actorId: req.auth!.id,
      actorLabel: req.auth!.publicId,
      action: 'catalog.delete',
      entityType: 'service_category',
      entityId: String(id),
      context: { name: node.name },
    });
    ok(res, { id, deleted: true });
  },
);
