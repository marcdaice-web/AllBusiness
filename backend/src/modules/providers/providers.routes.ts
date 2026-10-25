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

const profileSchema = z.object({
  legalName: z.string().trim().max(160).optional(),
  bio: z.string().trim().max(1000).optional(),
  yearsExperience: z.number().int().min(0).max(60).nullable().optional(),
  specialtyIds: z.array(z.number().int().positive()).max(20).optional(),
  serviceAreas: z.array(z.string().trim().min(2).max(120)).max(20).optional(),
});

export const providersRouter = Router();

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

/** GET /api/v1/providers — annuaire des prestataires (droit dédié) */
providersRouter.get('/', authenticate, requirePermission('provider.view_all'), async (_req, res) => {
  const rows = await query(
    `SELECT u.public_id, u.first_name, u.last_name, u.business_name, u.status,
            p.legal_name, p.bio,
            (SELECT status FROM kyc_cases WHERE user_id = u.id ORDER BY id DESC LIMIT 1) AS kyc_status
     FROM provider_profiles p
     JOIN users u ON u.id = p.user_id
     ORDER BY u.id DESC LIMIT 200`,
  );
  ok(res, rows);
});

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
