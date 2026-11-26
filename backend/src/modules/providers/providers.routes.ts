import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../common/middlewares/authenticate.middleware.js';
import { requirePermission } from '../../common/middlewares/authorize.middleware.js';
import { validate } from '../../common/middlewares/validate.middleware.js';
import { ok } from '../../common/http.js';
import { AppError } from '../../common/errors/app-error.js';
import { query, queryOne, withTransaction } from '../../config/database.js';
import { audit } from '../../common/utils/audit.js';

import { checkProviderEligibility } from './providers.service.js';

const listQuerySchema = z
  .object({
    q: z.string().trim().max(120).optional(),
    /** Secteur : identifiant numérique ou slug (racine du catalogue). */
    sector: z.string().trim().max(160).optional(),
    /** Sous-secteur : identifiant numérique ou slug (catégorie enfant). */
    subsector: z.string().trim().max(160).optional(),
    /** Zone d'intervention déclarée (recherche partielle). */
    zone: z.string().trim().max(120).optional(),
    /** Ancienneté minimale en années. */
    minExperience: z.coerce.number().int().min(0).max(60).optional(),
    /** Uniquement les dossiers KYC validés. */
    kyc: z.enum(['approved', 'pending', 'rejected']).optional(),
  })
  .strict();

const profileSchema = z.object({
  legalName: z.string().trim().max(160).optional(),
  bio: z.string().trim().max(1000).optional(),
  yearsExperience: z.number().int().min(0).max(60).nullable().optional(),
  specialtyIds: z.array(z.number().int().positive()).max(20).optional(),
  serviceAreas: z.array(z.string().trim().min(2).max(120)).max(20).optional(),
});

interface CategoryRef {
  id: number;
  parent_id: number | null;
  name: string;
  slug: string;
}

export const providersRouter = Router();

/** Résout une catégorie par identifiant numérique OU par slug (filtres combinables). */
async function resolveCategory(value: string | undefined): Promise<CategoryRef | null> {
  if (!value) return null;
  const numeric = Number(value);
  const row = Number.isInteger(numeric) && numeric > 0
    ? await queryOne<CategoryRef>(
        'SELECT id, parent_id, name, slug FROM service_categories WHERE id = ?',
        [numeric],
      )
    : await queryOne<CategoryRef>(
        'SELECT id, parent_id, name, slug FROM service_categories WHERE slug = ?',
        [value],
      );
  return row ?? null;
}

/** GET /api/v1/providers/me — profil prestataire connecté */
providersRouter.get('/me', authenticate, async (req, res) => {
  const userId = req.auth!.id;
  const profile = await queryOne(
    'SELECT user_id, legal_name, bio, years_experience, status FROM provider_profiles WHERE user_id = ?',
    [userId],
  );
  const specialties = await query(
    `SELECT c.id, c.name, c.slug FROM provider_specialties ps
     JOIN service_categories c ON c.id = ps.category_id WHERE ps.provider_id = ?`,
    [userId],
  );
  const areas = await query('SELECT id, area_name FROM provider_service_areas WHERE provider_id = ?', [userId]);
  const eligibility = await checkProviderEligibility(userId);
  ok(res, { profile: profile ?? null, specialties, serviceAreas: areas, eligibility });
});

/** PUT /api/v1/providers/me — création / mise à jour du profil (§7.2) */
providersRouter.put('/me', authenticate, validate(profileSchema), async (req, res) => {
  const auth = req.auth!;
  if (auth.accountType !== 'provider') throw AppError.forbidden('Réservé aux comptes prestataires');

  const body = req.body as z.infer<typeof profileSchema>;

  await withTransaction(async (conn) => {
    await conn.query(
      `INSERT INTO provider_profiles (user_id, legal_name, bio, years_experience, status)
       VALUES (?, ?, ?, ?, 'active')
       ON DUPLICATE KEY UPDATE legal_name = COALESCE(?, legal_name), bio = COALESCE(?, bio),
                               years_experience = COALESCE(?, years_experience)`,
      [
        auth.id,
        body.legalName ?? null,
        body.bio ?? null,
        body.yearsExperience ?? null,
        body.legalName ?? null,
        body.bio ?? null,
        body.yearsExperience ?? null,
      ],
    );
    if (body.specialtyIds) {
      await conn.query('DELETE FROM provider_specialties WHERE provider_id = ?', [auth.id]);
      for (const catId of body.specialtyIds) {
        await conn.query(
          'INSERT IGNORE INTO provider_specialties (provider_id, category_id) SELECT ?, id FROM service_categories WHERE id = ?',
          [auth.id, catId],
        );
      }
    }
    if (body.serviceAreas) {
      await conn.query('DELETE FROM provider_service_areas WHERE provider_id = ?', [auth.id]);
      for (const area of body.serviceAreas) {
        await conn.query('INSERT INTO provider_service_areas (provider_id, area_name) VALUES (?, ?)', [
          auth.id,
          area,
        ]);
      }
    }
  });

  await audit({
    actorId: auth.id,
    actorLabel: auth.publicId,
    action: 'provider.profile_updated',
    entityType: 'provider_profile',
    entityId: String(auth.id),
  });
  ok(res, { updated: true });
});

/**
 * GET /api/v1/providers — annuaire des prestataires avec filtres secteur/sous-secteur.
 * - `q` : recherche textuelle (nom, entreprise, activité, bio).
 * - `sector` : secteur (catégorie racine), identifiant ou slug.
 * - `subsector` : sous-secteur (catégorie enfant), identifiant ou slug.
 * - les droits restent identiques : `provider.view_all` (administrateurs, OPS) ou
 *   `provider.search` (clients, vendeurs, agents).
 * Réponse : { items, sectors, total } — `sectors` alimente les listes déroulantes.
 */
providersRouter.get(
  '/',
  authenticate,
  requirePermission('provider.view_all', 'provider.search'),
  async (req, res) => {
    const parsed = listQuerySchema.safeParse(req.query);
    if (!parsed.success) return ok(res, { items: [], sectors: [], total: 0 });
    const { q, sector, subsector, zone, minExperience, kyc } = parsed.data;

    const where: string[] = [];
    const params: unknown[] = [];

    if (q) {
      const like = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
      where.push(
        '(u.first_name LIKE ? OR u.last_name LIKE ? OR u.business_name LIKE ? OR p.legal_name LIKE ? OR p.bio LIKE ?)',
      );
      params.push(like, like, like, like, like);
    }

    const sectorRef = await resolveCategory(sector);
    if (sector) {
      if (!sectorRef) return ok(res, { items: [], sectors: await catalogTree(), total: 0 });
      where.push(
        `EXISTS (
           SELECT 1 FROM provider_specialties psx
           JOIN service_categories cx ON cx.id = psx.category_id
           WHERE psx.provider_id = p.user_id AND (cx.id = ? OR cx.parent_id = ?)
         )`,
      );
      params.push(sectorRef.id, sectorRef.id);
    }

    const subsectorRef = await resolveCategory(subsector);
    if (subsector) {
      if (!subsectorRef) return ok(res, { items: [], sectors: await catalogTree(), total: 0 });
      where.push(
        `EXISTS (
           SELECT 1 FROM provider_specialties psx
           JOIN service_categories cx ON cx.id = psx.category_id
           WHERE psx.provider_id = p.user_id AND (cx.id = ? OR cx.parent_id = ?)
         )`,
      );
      params.push(subsectorRef.id, subsectorRef.id);
    }
    if (zone) {
      where.push(
        `EXISTS (
           SELECT 1 FROM provider_service_areas za
           WHERE za.provider_id = p.user_id AND za.area_name LIKE ?
         )`,
      );
      params.push(`%${zone.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
    }
    if (minExperience !== undefined) {
      where.push('COALESCE(p.years_experience, 0) >= ?');
      params.push(minExperience);
    }
    if (kyc) {
      where.push(
        `(SELECT kc.status FROM kyc_cases kc WHERE kc.user_id = u.id ORDER BY kc.id DESC LIMIT 1) = ?`,
      );
      params.push(kyc);
    }

    const rows = await query<Record<string, unknown>[]>(
      `SELECT u.public_id, u.first_name, u.last_name, u.business_name, u.status,
              u.city, u.zone,
              p.legal_name, p.bio, p.years_experience,
              JSON_UNQUOTE(JSON_EXTRACT(u.profile_details, '$.workMode')) AS work_mode,
              JSON_UNQUOTE(JSON_EXTRACT(u.profile_details, '$.country')) AS country,
              (SELECT status FROM kyc_cases WHERE user_id = u.id ORDER BY id DESC LIMIT 1) AS kyc_status,
              (SELECT GROUP_CONCAT(DISTINCT c2.name ORDER BY c2.name SEPARATOR ' · ')
                 FROM provider_specialties ps2
                 JOIN service_categories c2 ON c2.id = ps2.category_id
                WHERE ps2.provider_id = p.user_id) AS specialties,
              (SELECT GROUP_CONCAT(DISTINCT a.area_name ORDER BY a.area_name SEPARATOR ' · ')
                 FROM provider_service_areas a
                WHERE a.provider_id = p.user_id) AS service_areas
       FROM provider_profiles p
       JOIN users u ON u.id = p.user_id
       ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
       ORDER BY u.id DESC
       LIMIT 200`,
      params,
    );

    const items = rows.map((r) => ({
      public_id: String(r.public_id),
      first_name: (r.first_name as string | null) ?? null,
      last_name: (r.last_name as string | null) ?? null,
      business_name: (r.business_name as string | null) ?? null,
      legal_name: (r.legal_name as string | null) ?? null,
      city: (r.city as string | null) ?? null,
      zone: (r.zone as string | null) ?? null,
      work_mode: (r.work_mode as string | null) ?? null,
      country: (r.country as string | null) ?? null,
      bio: (r.bio as string | null) ?? null,
      years_experience: r.years_experience === null ? null : Number(r.years_experience),
      status: String(r.status),
      kyc_status: (r.kyc_status as string | null) ?? null,
      specialties: (r.specialties as string | null) ?? null,
      service_areas: (r.service_areas as string | null) ?? null,
    }));

    ok(res, { items, sectors: await catalogTree(), total: items.length });
  },
);

/** Arborescence des secteurs actifs pour les filtres de l'annuaire. */
async function catalogTree(): Promise<{ id: number; name: string; subsectors: { id: number; name: string }[] }[]> {
  const rows = await query<{ id: number; parent_id: number | null; name: string }[]>(
    "SELECT id, parent_id, name FROM service_categories WHERE status = 'active' ORDER BY parent_id IS NOT NULL, name",
  );
  const roots = rows.filter((r) => r.parent_id === null);
  return roots.map((root) => ({
    id: root.id,
    name: root.name,
    subsectors: rows
      .filter((r) => r.parent_id === root.id)
      .map((r) => ({ id: r.id, name: r.name })),
  }));
}

/** GET /api/v1/providers/:publicId — fiche publique d'un prestataire (consultation du profil). */
providersRouter.get(
  '/:publicId',
  authenticate,
  requirePermission('provider.view_all', 'provider.search'),
  async (req, res) => {
    const provider = await queryOne<Record<string, unknown>>(
      `SELECT u.public_id, u.first_name, u.last_name, u.business_name, u.status,
              u.account_type, p.legal_name, p.bio, p.years_experience,
              (SELECT status FROM kyc_cases WHERE user_id = u.id ORDER BY id DESC LIMIT 1) AS kyc_status
       FROM provider_profiles p
       JOIN users u ON u.id = p.user_id
       WHERE u.public_id = ?`,
      [req.params.publicId],
    );
    if (!provider) throw AppError.notFound('Prestataire introuvable');

    const userId = await queryOne<{ id: number }>('SELECT id FROM users WHERE public_id = ?', [
      req.params.publicId,
    ]);
    const specialties = userId
      ? await query<{ id: number; name: string; slug: string; parent_name: string | null }[]>(
          `SELECT c.id, c.name, c.slug, pc.name AS parent_name
           FROM provider_specialties ps
           JOIN service_categories c ON c.id = ps.category_id
           LEFT JOIN service_categories pc ON pc.id = c.parent_id
           WHERE ps.provider_id = ?
           ORDER BY c.name`,
          [userId.id],
        )
      : [];
    const areas = userId
      ? await query<{ area_name: string }[]>(
          'SELECT area_name FROM provider_service_areas WHERE provider_id = ? ORDER BY area_name',
          [userId.id],
        )
      : [];

    ok(res, {
      publicId: String(provider.public_id),
      firstName: (provider.first_name as string | null) ?? null,
      lastName: (provider.last_name as string | null) ?? null,
      businessName: (provider.business_name as string | null) ?? null,
      legalName: (provider.legal_name as string | null) ?? null,
      bio: (provider.bio as string | null) ?? null,
      yearsExperience: provider.years_experience === null ? null : Number(provider.years_experience),
      status: String(provider.status),
      accountType: String(provider.account_type),
      kycStatus: (provider.kyc_status as string | null) ?? null,
      specialties: specialties.map((s) => ({
        id: s.id,
        name: s.name,
        slug: s.slug,
        sector: s.parent_name,
      })),
      serviceAreas: areas.map((a) => a.area_name),
    });
  },
);

/** GET /api/v1/providers/:publicId/eligibility — éligibilité aux missions (§7.3) */
providersRouter.get(
  '/:publicId/eligibility',
  authenticate,
  requirePermission('mission.create_order', 'provider.view_all', 'kyc.view_queue'),
  async (req, res) => {
    const user = await queryOne<{ id: number }>('SELECT id FROM users WHERE public_id = ?', [
      req.params.publicId,
    ]);
    if (!user) throw AppError.notFound('Prestataire introuvable');
    ok(res, await checkProviderEligibility(user.id));
  },
);
