import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { authenticate } from '../../common/middlewares/authenticate.middleware.js';
import { requirePermission } from '../../common/middlewares/authorize.middleware.js';
import { validate } from '../../common/middlewares/validate.middleware.js';
import { ok } from '../../common/http.js';
import { AppError } from '../../common/errors/app-error.js';
import { query, queryOne, withTransaction, execute } from '../../config/database.js';
import { avatarUpload } from '../../common/middlewares/upload.middleware.js';
import { registerUploadedFile } from '../kyc/kyc.service.js';
import { audit } from '../../common/utils/audit.js';
import { notify } from '../../common/utils/notifications.js';
import { ensureUnique } from '../../common/utils/reference-generator.js';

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
  isVisible: z.boolean().optional(),
  city: z.string().trim().max(80).optional(),
  zone: z.string().trim().max(120).optional(),
  legalName: z.string().trim().max(160).optional(),
  bio: z.string().trim().max(1000).optional(),
  yearsExperience: z.number().int().min(0).max(60).nullable().optional(),
  specialtyIds: z.array(z.number().int().positive()).max(20).optional(),
  serviceAreas: z.array(z.string().trim().min(2).max(120)).max(20).optional(),
  /** Informations professionnelles complémentaires (7.2) : conservées dans
   *  users.profile_details.professional et exploitables par les opérations. */
  professionalTitle: z.string().trim().max(120).optional(),
  qualifications: z.array(z.string().trim().min(2).max(160)).max(20).optional(),
  certifications: z.array(z.string().trim().min(2).max(160)).max(20).optional(),
  trainings: z.array(z.string().trim().min(2).max(200)).max(20).optional(),
  experiences: z.array(z.string().trim().min(3).max(300)).max(20).optional(),
  achievements: z.string().trim().max(1200).optional(),
  availability: z.enum(['available', 'busy', 'unavailable']).optional(),
  /** Coordonnées Mobile Money DU PRESTATAIRE (rémunérations), distinctes des numéros officiels. */
  payoutMtnNumber: z.string().trim().max(20).optional(),
  payoutAirtelNumber: z.string().trim().max(20).optional(),
});

/** Numéro Mobile Money : 8 à 15 chiffres (espaces, points, tirets et « + » tolérés). */
function cleanMoneyNumber(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const digits = trimmed.replace(/[^0-9]/g, '');
  if (digits.length < 8 || digits.length > 15) {
    throw AppError.validation('Numéro Mobile Money invalide : indiquez entre 8 et 15 chiffres');
  }
  return digits;
}

interface ProfessionalDetails {
  professionalTitle?: string | null;
  qualifications?: string[];
  certifications?: string[];
  trainings?: string[];
  experiences?: string[];
  achievements?: string | null;
  availability?: 'available' | 'busy' | 'unavailable' | null;
}

function readProfessional(details: unknown): ProfessionalDetails {
  const raw = typeof details === 'string' ? safeJson(details) : details;
  if (!raw || typeof raw !== 'object') return {};
  const professional = (raw as { professional?: unknown }).professional;
  if (!professional || typeof professional !== 'object') return {};
  const p = professional as Record<string, unknown>;
  const strings = (value: unknown): string[] =>
    Array.isArray(value)
      ? value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      : [];
  return {
    professionalTitle: typeof p.professionalTitle === 'string' ? p.professionalTitle : null,
    qualifications: strings(p.qualifications),
    certifications: strings(p.certifications),
    trainings: strings(p.trainings),
    experiences: strings(p.experiences),
    achievements: typeof p.achievements === 'string' ? p.achievements : null,
    availability:
      p.availability === 'available' || p.availability === 'busy' || p.availability === 'unavailable'
        ? p.availability
        : null,
  };
}

function readExtraSkills(details: unknown): string[] {
  const raw = typeof details === 'string' ? safeJson(details) : details;
  if (!raw || typeof raw !== 'object') return [];
  const skills = (raw as { extraSkills?: unknown }).extraSkills;
  return Array.isArray(skills)
    ? skills.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    : [];
}

function safeJson(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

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
  const profile = await queryOne<{ id: number; is_visible: number }>(
    'SELECT id, user_id, legal_name, bio, years_experience, status, is_visible, payout_mtn_number, payout_airtel_number FROM provider_profiles WHERE user_id = ?',
    [userId],
  );
  // `provider_id` référence provider_profiles(id), jamais users(id).
  const providerProfileId = profile?.id ?? 0;
  const specialties = await query(
    `SELECT c.id, c.name, c.slug, parent.name AS sector
     FROM provider_specialties ps
     JOIN service_categories c ON c.id = ps.category_id
     LEFT JOIN service_categories parent ON parent.id = c.parent_id
     WHERE ps.provider_id = ? ORDER BY parent.name, c.name`,
    [providerProfileId],
  );
  const areas = await query('SELECT id, area_name FROM provider_service_areas WHERE provider_id = ?', [providerProfileId]);
  const eligibility = await checkProviderEligibility(userId);
  const account = await queryOne<Record<string, unknown>>(
    `SELECT public_id, first_name, last_name, business_name, email, phone,
            address, city, zone, avatar_url, profile_details, created_at
     FROM users WHERE id = ?`,
    [userId],
  );
  const details = account?.profile_details ?? null;
  const realizations = profile?.id
    ? await query(
        `SELECT r.id, r.title, r.description, r.created_at, f.public_id AS photo_public_id
         FROM provider_realizations r LEFT JOIN stored_files f ON f.id = r.photo_file_id
         WHERE r.provider_profile_id = ? ORDER BY r.id DESC`,
        [profile.id],
      )
    : [];
  ok(res, {
    profile: profile
      ? { ...profile, is_visible: Boolean(profile.is_visible) }
      : null,
    specialties,
    serviceAreas: areas,
    eligibility,
    isVisible: profile ? Boolean(profile.is_visible) : true,
    avatarUrl: account?.avatar_url ?? null,
    realizations: realizations.map((r: any) => ({
      id: Number(r.id),
      title: String(r.title),
      description: r.description ? String(r.description) : null,
      photoFileId: r.photo_public_id ? String(r.photo_public_id) : null,
      createdAt: r.created_at,
    })),
    // Données réellement renseignées à l'inscription (identité, localisation).
    user: account
      ? {
          publicId: account.public_id,
          firstName: account.first_name,
          lastName: account.last_name,
          businessName: account.business_name,
          email: account.email,
          phone: account.phone,
          address: account.address,
          city: account.city,
          zone: account.zone,
          avatarUrl: account.avatar_url ?? null,
          createdAt: account.created_at,
        }
      : null,
    professional: readProfessional(details),
    extraSkills: readExtraSkills(details),
  });
});

/** PUT /api/v1/providers/me — création / mise à jour du profil (§7.2) */
providersRouter.put('/me', authenticate, validate(profileSchema), async (req, res) => {
  const auth = req.auth!;
  if (auth.accountType !== 'provider') throw AppError.forbidden('Réservé aux comptes prestataires');

  const body = req.body as z.infer<typeof profileSchema>;

  const payoutMtn = body.payoutMtnNumber !== undefined ? cleanMoneyNumber(body.payoutMtnNumber) : undefined;
  const payoutAirtel = body.payoutAirtelNumber !== undefined ? cleanMoneyNumber(body.payoutAirtelNumber) : undefined;

  await withTransaction(async (conn) => {
    const isVisibleValue = body.isVisible === undefined ? null : body.isVisible ? 1 : 0;
    await conn.query(
      `INSERT INTO provider_profiles (user_id, legal_name, bio, years_experience, status, is_visible, payout_mtn_number, payout_airtel_number)
       VALUES (?, ?, ?, ?, 'active', COALESCE(?, 1), ?, ?)
       ON DUPLICATE KEY UPDATE legal_name = COALESCE(?, legal_name), bio = COALESCE(?, bio),
                               years_experience = COALESCE(?, years_experience),
                               is_visible = IF(?, ?, is_visible),
                               payout_mtn_number = IF(?, ?, payout_mtn_number),
                               payout_airtel_number = IF(?, ?, payout_airtel_number)`,
      [
        auth.id,
        body.legalName ?? null,
        body.bio ?? null,
        body.yearsExperience ?? null,
        isVisibleValue,
        payoutMtn ?? null,
        payoutAirtel ?? null,
        body.legalName ?? null,
        body.bio ?? null,
        body.yearsExperience ?? null,
        body.isVisible !== undefined ? 1 : 0,
        isVisibleValue ?? 1,
        // Un champ explicitement vidé doit pouvoir être effacé : on distingue
        // « non transmis » (undefined) de « vidé » (chaîne vide).
        payoutMtn !== undefined ? 1 : 0,
        payoutMtn ?? null,
        payoutAirtel !== undefined ? 1 : 0,
        payoutAirtel ?? null,
      ],
    );
    // Localisation déclarée par le prestataire (ville / quartier).
    if (body.city !== undefined || body.zone !== undefined) {
      await conn.query(
        'UPDATE users SET city = COALESCE(?, city), zone = COALESCE(?, zone) WHERE id = ?',
        [body.city ?? null, body.zone ?? null, auth.id],
      );
    }
    // Informations professionnelles complémentaires : le JSON est fusionné, les
    // champs non transmis restent inchangés (aucune perte de données).
    const professional: Record<string, unknown> = {};
    if (body.professionalTitle !== undefined) professional.professionalTitle = body.professionalTitle;
    if (body.qualifications !== undefined) professional.qualifications = body.qualifications;
    if (body.certifications !== undefined) professional.certifications = body.certifications;
    if (body.trainings !== undefined) professional.trainings = body.trainings;
    if (body.experiences !== undefined) professional.experiences = body.experiences;
    if (body.achievements !== undefined) professional.achievements = body.achievements;
    if (body.availability !== undefined) professional.availability = body.availability;
    if (Object.keys(professional).length > 0) {
      await conn.query(
        'UPDATE users SET profile_details = JSON_MERGE_PATCH(COALESCE(profile_details, JSON_OBJECT()), ?) WHERE id = ?',
        [JSON.stringify({ professional }), auth.id],
      );
    }
    const profileRow = await queryOne<{ id: number }>(
      'SELECT id FROM provider_profiles WHERE user_id = ?',
      [auth.id],
    );
    const providerProfileId = profileRow?.id ?? 0;
    if (body.specialtyIds) {
      await conn.query('DELETE FROM provider_specialties WHERE provider_id = ?', [providerProfileId]);
      for (const catId of body.specialtyIds) {
        await conn.query(
          'INSERT IGNORE INTO provider_specialties (provider_id, category_id) SELECT ?, id FROM service_categories WHERE id = ?',
          [providerProfileId, catId],
        );
      }
    }
    if (body.serviceAreas) {
      await conn.query('DELETE FROM provider_service_areas WHERE provider_id = ?', [providerProfileId]);
      for (const area of body.serviceAreas) {
        await conn.query('INSERT INTO provider_service_areas (provider_id, area_name) VALUES (?, ?)', [
          providerProfileId,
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

    // Les clients (et tout compte sans provider.view_all) ne voient que les
    // prestataires dont le dossier KYC est validé et le compte actif.
    // La restriction est appliquée côté serveur, jamais seulement dans l'interface.
    const canViewAll = req.auth?.permissions?.has('provider.view_all');
    const isClientAccount = ['individual', 'company'].includes(req.auth?.accountType ?? '');
    if (!canViewAll || isClientAccount) {
      where.push("u.status = 'active'");
      where.push(
        `EXISTS (
           SELECT 1 FROM kyc_cases kc
           WHERE kc.user_id = u.id AND kc.case_type = 'provider'
             AND kc.status = 'approved'
             AND kc.id = (SELECT MAX(kc2.id) FROM kyc_cases kc2 WHERE kc2.user_id = u.id)
         )`,
      );
    }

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
           WHERE psx.provider_id = p.id AND (cx.id = ? OR cx.parent_id = ?)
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
           WHERE psx.provider_id = p.id AND (cx.id = ? OR cx.parent_id = ?)
         )`,
      );
      params.push(subsectorRef.id, subsectorRef.id);
    }
    if (zone) {
      where.push(
        `EXISTS (
           SELECT 1 FROM provider_service_areas za
           WHERE za.provider_id = p.id AND za.area_name LIKE ?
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
              u.city, u.zone, u.profile_details,
              p.legal_name, p.bio, p.years_experience,
              p.payout_mtn_number, p.payout_airtel_number,
              JSON_UNQUOTE(JSON_EXTRACT(u.profile_details, '$.workMode')) AS work_mode,
              JSON_UNQUOTE(JSON_EXTRACT(u.profile_details, '$.country')) AS country,
              JSON_UNQUOTE(JSON_EXTRACT(u.profile_details, '$.professional.professionalTitle')) AS professional_title,
              JSON_UNQUOTE(JSON_EXTRACT(u.profile_details, '$.professional.availability')) AS availability,
              JSON_UNQUOTE(JSON_EXTRACT(u.profile_details, '$.professional.qualifications')) AS qualifications_json,
              (SELECT status FROM kyc_cases WHERE user_id = u.id ORDER BY id DESC LIMIT 1) AS kyc_status,
              (SELECT GROUP_CONCAT(DISTINCT c2.name ORDER BY c2.name SEPARATOR ' · ')
                 FROM provider_specialties ps2
                 JOIN service_categories c2 ON c2.id = ps2.category_id
                WHERE ps2.provider_id = p.id) AS specialties,
              (SELECT GROUP_CONCAT(DISTINCT a.area_name ORDER BY a.area_name SEPARATOR ' · ')
                 FROM provider_service_areas a
                WHERE a.provider_id = p.id) AS service_areas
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
      professional_title: (r.professional_title as string | null) ?? null,
      availability: (r.availability as string | null) ?? null,
      payout_mtn_number: (r.payout_mtn_number as string | null) ?? null,
      payout_airtel_number: (r.payout_airtel_number as string | null) ?? null,
      qualifications: readProfessional(r.profile_details).qualifications ?? [],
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

/* ------------------------------------------------------------------
 * VITRINE PUBLIQUE (page de présentation, visiteurs non connectés)
 * Lecture seule : uniquement les prestataires ACTIFS dont le dossier KYC est
 * validé, et JAMAIS de coordonnées personnelles (téléphone, Mobile Money,
 * adresse exacte). Les règles internes de l'annuaire restent inchangées.
 * ------------------------------------------------------------------ */
const PUBLIC_PROVIDER_CONDITION = `u.status = 'active'
  AND u.account_type = 'provider'
  AND COALESCE(p.is_visible, 1) = 1
  AND EXISTS (
    SELECT 1 FROM kyc_cases kc
    WHERE kc.user_id = u.id AND kc.case_type = 'provider' AND kc.status = 'approved'
      AND kc.id = (SELECT MAX(kc2.id) FROM kyc_cases kc2 WHERE kc2.user_id = u.id)
  )`;

interface PublicProviderRow {
  profile_id: number;
  public_id: string;
  first_name: string | null;
  last_name: string | null;
  business_name: string | null;
  legal_name: string | null;
  bio: string | null;
  years_experience: number | null;
  city: string | null;
  zone: string | null;
  avatar_url: string | null;
  profile_details: unknown;
}

function publicProviderName(row: PublicProviderRow): string {
  const person = `${row.first_name ?? ''} ${row.last_name ?? ''}`.trim();
  return row.legal_name || row.business_name || person || row.public_id;
}

/** Construit la fiche publique à partir des lignes lues (aucun champ privé). */
async function mapPublicProviders(rows: PublicProviderRow[]) {
  if (rows.length === 0) return [];
  const profileIds = rows.map((r) => Number(r.profile_id));
  const specialties = await query<{ provider_id: number; id: number; name: string; slug: string; parent_name: string | null }[]>(
    `SELECT ps.provider_id, c.id, c.name, c.slug, pc.name AS parent_name
     FROM provider_specialties ps
     JOIN service_categories c ON c.id = ps.category_id
     LEFT JOIN service_categories pc ON pc.id = c.parent_id
     WHERE ps.provider_id IN (?) ORDER BY c.name`,
    [profileIds],
  );
  const areas = await query<{ provider_id: number; area_name: string }[]>(
    'SELECT provider_id, area_name FROM provider_service_areas WHERE provider_id IN (?) ORDER BY area_name',
    [profileIds],
  );
  const ratings = await query<{ profile_id: number; avg_rating: number | null; review_count: number }[]>(
    `SELECT pp.id AS profile_id, AVG(r.rating) AS avg_rating, COUNT(*) AS review_count
     FROM provider_reviews r
     JOIN provider_profiles pp ON pp.user_id = r.provider_user_id
     WHERE pp.id IN (?) AND r.status = 'published'
     GROUP BY pp.id`,
    [profileIds],
  );
  const ratingByProfile = new Map(ratings.map((r) => [Number(r.profile_id), r]));
  const realizations = await query<{ provider_profile_id: number; id: number; title: string; description: string | null }[]>(
    `SELECT provider_profile_id, id, title, description
     FROM provider_realizations WHERE provider_profile_id IN (?) ORDER BY id DESC`,
    [profileIds],
  );
  const realizationsByProfile = new Map<number, any[]>();
  for (const r of realizations) {
    const list = realizationsByProfile.get(Number(r.provider_profile_id)) ?? [];
    list.push({
      id: Number(r.id),
      title: String(r.title),
      description: r.description ? String(r.description) : null,
      photoUrl: `/api/v1/providers/realizations/${r.id}/photo`,
    });
    realizationsByProfile.set(Number(r.provider_profile_id), list);
  }
  return rows.map((row) => ({
    publicId: String(row.public_id),
    name: publicProviderName(row),
    firstName: row.first_name ?? null,
    lastName: row.last_name ?? null,
    businessName: row.business_name ?? null,
    legalName: row.legal_name ?? null,
    bio: row.bio ?? null,
    yearsExperience: row.years_experience === null ? null : Number(row.years_experience),
    city: row.city ?? null,
    zone: row.zone ?? null,
    avatarUrl: row.avatar_url ? `/api/v1/providers/public/${row.public_id}/avatar` : null,
    specialties: specialties
      .filter((s) => Number(s.provider_id) === Number(row.profile_id))
      .map((s) => ({ id: s.id, name: s.name, slug: s.slug, sector: s.parent_name })),
    serviceAreas: areas
      .filter((a) => Number(a.provider_id) === Number(row.profile_id))
      .map((a) => a.area_name),
    professional: readProfessional(row.profile_details),
    extraSkills: readExtraSkills(row.profile_details),
    averageRating: (() => {
      const found = ratingByProfile.get(Number(row.profile_id));
      return found?.avg_rating != null ? Math.round(Number(found.avg_rating) * 10) / 10 : null;
    })(),
    reviewCount: Number(ratingByProfile.get(Number(row.profile_id))?.review_count ?? 0),
    realizations: (realizationsByProfile.get(Number(row.profile_id)) ?? []).slice(0, 8),
  }));
}

const publicListQuerySchema = z
  .object({
    q: z.string().trim().max(120).optional(),
    sector: z.string().trim().max(160).optional(),
    city: z.string().trim().max(80).optional(),
  })
  .strict();

/** GET /api/v1/providers/public — annuaire public (visiteurs). */
providersRouter.get('/public', async (req, res) => {
  const parsed = publicListQuerySchema.safeParse(req.query);
  if (!parsed.success) return ok(res, { items: [], sectors: await catalogTree(), total: 0 });
  const { q, sector, city } = parsed.data;
  const where = [PUBLIC_PROVIDER_CONDITION];
  const params: unknown[] = [];
  if (q) {
    const like = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    where.push('(u.first_name LIKE ? OR u.last_name LIKE ? OR u.business_name LIKE ? OR p.legal_name LIKE ? OR p.bio LIKE ?)');
    params.push(like, like, like, like, like);
  }
  if (city) {
    where.push('u.city = ?');
    params.push(city);
  }
  if (sector) {
    const sectorRef = await resolveCategory(sector);
    if (!sectorRef) return ok(res, { items: [], sectors: await catalogTree(), total: 0 });
    where.push(
      `EXISTS (
         SELECT 1 FROM provider_specialties psx
         JOIN service_categories cx ON cx.id = psx.category_id
         WHERE psx.provider_id = p.id AND (cx.id = ? OR cx.parent_id = ?)
       )`,
    );
    params.push(sectorRef.id, sectorRef.id);
  }
  const rows = await query<PublicProviderRow[]>(
    `SELECT p.id AS profile_id, u.public_id, u.first_name, u.last_name, u.business_name,
            u.city, u.zone, u.avatar_url, u.profile_details,
            p.legal_name, p.bio, p.years_experience
     FROM provider_profiles p JOIN users u ON u.id = p.user_id
     WHERE ${where.join(' AND ')}
     ORDER BY p.years_experience DESC, u.first_name ASC
     LIMIT 60`,
    params,
  );
  ok(res, { items: await mapPublicProviders(rows), sectors: await catalogTree(), total: rows.length });
});

/** GET /api/v1/providers/public/:publicId/avatar — photo de profil publique. */
providersRouter.get('/public/:publicId/avatar', async (req, res) => {
  const row = await queryOne<{ avatar_url: string | null }>(
    `SELECT u.avatar_url FROM provider_profiles p JOIN users u ON u.id = p.user_id
     WHERE u.public_id = ? AND ${PUBLIC_PROVIDER_CONDITION}`,
    [req.params.publicId],
  );
  if (!row?.avatar_url) throw AppError.notFound('Aucune photo de profil');
  const file = await queryOne<{ storage_path: string; mime_type: string; original_name: string }>(
    'SELECT storage_path, mime_type, original_name FROM stored_files WHERE public_id = ?',
    [row.avatar_url],
  );
  if (!file) throw AppError.notFound('Aucune photo de profil');
  const fullPath = path.resolve(process.cwd(), process.env.STORAGE_DIR ?? './storage', file.storage_path);
  if (!fs.existsSync(fullPath)) throw AppError.notFound('Fichier de photo introuvable');
  res.setHeader('Content-Type', file.mime_type);
  res.setHeader('Content-Disposition', `inline; filename="${path.basename(file.original_name).replace(/["\\]/g, '')}"`);
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.sendFile(fullPath);
});

/** GET /api/v1/providers/public/:publicId — fiche publique d'un prestataire. */
providersRouter.get('/public/:publicId', async (req, res) => {
  const rows = await query<PublicProviderRow[]>(
    `SELECT p.id AS profile_id, u.public_id, u.first_name, u.last_name, u.business_name,
            u.city, u.zone, u.avatar_url, u.profile_details,
            p.legal_name, p.bio, p.years_experience
     FROM provider_profiles p JOIN users u ON u.id = p.user_id
     WHERE u.public_id = ? AND ${PUBLIC_PROVIDER_CONDITION}`,
    [req.params.publicId],
  );
  if (rows.length === 0) throw AppError.notFound('Prestataire introuvable');
  const [item] = await mapPublicProviders(rows);
  ok(res, item);
});

/** Avis clients publiés d'un prestataire (mission réellement terminée). */
const providerReviewSchema = z
  .object({
    rating: z.number().int().min(1).max(5),
    comment: z.string().trim().min(3).max(1000).optional(),
  })
  .strict();

/** Résout le prestataire public (actif + KYC validé) ou 404. */
async function findPublicProviderUser(publicId: string) {
  return queryOne<{ id: number; name: string }>(
    `SELECT u.id,
            COALESCE(u.business_name, TRIM(CONCAT(COALESCE(u.first_name, ''), ' ', COALESCE(u.last_name, '')))) AS name
     FROM provider_profiles p JOIN users u ON u.id = p.user_id
     WHERE u.public_id = ? AND ${PUBLIC_PROVIDER_CONDITION}`,
    [publicId],
  );
}

/** GET /api/v1/providers/public/:publicId/reviews — avis publiés (visiteurs). */
providersRouter.get('/public/:publicId/reviews', async (req, res) => {
  const provider = await findPublicProviderUser(req.params.publicId);
  if (!provider) throw AppError.notFound('Prestataire introuvable');
  const rows = await query<Record<string, unknown>[]>(
    `SELECT r.public_id, r.rating, r.comment, r.provider_reply, r.replied_at, r.created_at,
            COALESCE(c.business_name, TRIM(CONCAT(COALESCE(c.first_name, ''), ' ', COALESCE(c.last_name, '')))) AS client_name
     FROM provider_reviews r JOIN users c ON c.id = r.client_user_id
     WHERE r.provider_user_id = ? AND r.status = 'published'
     ORDER BY r.created_at DESC LIMIT 100`,
    [provider.id],
  );
  const welcome = rows.reduce((sum, r) => sum + Number(r.rating), 0);
  ok(res, {
    items: rows.map((r) => ({
      publicId: String(r.public_id),
      clientName: String(r.client_name ?? 'Client'),
      rating: Number(r.rating),
      comment: r.comment ? String(r.comment) : '',
      providerReply: r.provider_reply ? String(r.provider_reply) : null,
      repliedAt: r.replied_at ?? null,
      createdAt: r.created_at,
    })),
   averageRating: rows.length > 0 ? Math.round((welcome / rows.length) * 10) / 10 : null,
    reviewCount: rows.length,
  });
});

/**
 * POST /api/v1/providers/public/:publicId/reviews — avis d'un client ayant
 * une mission TERMINÉE avec ce prestataire (completed/closed). Un seul avis
 * par mission. Le prestataire peut ensuite répondre (PATCH ci-dessous).
 */
providersRouter.post(
  '/public/:publicId/reviews',
  authenticate,
  validate(providerReviewSchema),
  async (req, res) => {
    const auth = req.auth!;
    const provider = await findPublicProviderUser(req.params.publicId);
    if (!provider) throw AppError.notFound('Prestataire introuvable');
    const mission = await queryOne<{ id: number; title: string }>(
      `SELECT id, title FROM missions
       WHERE provider_user_id = ? AND client_user_id = ? AND status IN ('completed', 'closed')
       ORDER BY id DESC LIMIT 1`,
      [provider.id, auth.id],
    );
    if (!mission) {
      throw AppError.forbidden("Un avis ne peut être publié qu'après une mission réellement terminée avec ce prestataire");
    }
    const existing = await queryOne<{ id: number }>(
      'SELECT id FROM provider_reviews WHERE mission_id = ?',
      [mission.id],
    );
    if (existing) throw AppError.conflict('Un avis a déjà été publié pour cette mission');
    const body = req.body as z.infer<typeof providerReviewSchema>;
    const publicId = await ensureUnique('provider_reviews', 'PRV');
    await query(
      `INSERT INTO provider_reviews (public_id, provider_user_id, client_user_id, mission_id, rating, comment, status)
       VALUES (?, ?, ?, ?, ?, ?, 'published')`,
      [publicId, provider.id, auth.id, mission.id, body.rating, body.comment ?? null],
    );
    await notify({
      userId: provider.id,
      event: 'provider.review_received',
      title: 'Nouvel avis client',
      body: `Un avis de ${body.rating} étoile(s) a été publié sur votre profil.`,
      channel: 'in_app',
    });
    ok(res, { publicId, status: 'published' }, undefined, 201);
  },
);

/** Schéma de la réponse d'un prestataire à un avis publié. */
const providerReviewReplySchema = z
  .object({
    reply: z.string().trim().min(2).max(1000),
    reviewPublicId: z.string().trim().min(1).max(40),
  })
  .strict();

/** PATCH /api/v1/providers/public/:publicId/reviews — réponse du prestataire à un avis publié. */
providersRouter.patch(
  '/public/:publicId/reviews',
  authenticate,
  validate(providerReviewReplySchema),
  async (req, res) => {
    const auth = req.auth!;
    const provider = await findPublicProviderUser(req.params.publicId);
    if (!provider || provider.id !== auth.id) {
      throw AppError.forbidden('Seul le prestataire concerné peut répondre à cet avis');
    }
    const { reply, reviewPublicId } = req.body as z.infer<typeof providerReviewReplySchema>;
    const review = await queryOne<{ client_user_id: number }>(
      'SELECT client_user_id FROM provider_reviews WHERE public_id = ? AND provider_user_id = ?',
      [reviewPublicId, provider.id],
    );
    if (!review) throw AppError.notFound('Avis introuvable');
    await query(
      'UPDATE provider_reviews SET provider_reply = ?, replied_at = NOW() WHERE public_id = ?',
      [reply, reviewPublicId],
    );
    await notify({
      userId: review.client_user_id,
      event: 'provider.review_replied',
      title: 'Réponse du prestataire',
      body: 'Le prestataire a répondu à votre avis.',
      channel: 'in_app',
    });
    ok(res, { replied: true });
  },
);

/** GET /api/v1/providers/:publicId — fiche publique d'un prestataire (consultation du profil). */
providersRouter.get(
  '/:publicId',
  authenticate,
  requirePermission('provider.view_all', 'provider.search'),
  async (req, res) => {
    const provider = await queryOne<Record<string, unknown>>(
      `SELECT p.id AS profile_id, u.public_id, u.first_name, u.last_name, u.business_name, u.status,
              u.account_type, u.address, u.city, u.zone, u.profile_details,
              p.legal_name, p.bio, p.years_experience,
              p.payout_mtn_number, p.payout_airtel_number,
              (SELECT status FROM kyc_cases WHERE user_id = u.id ORDER BY id DESC LIMIT 1) AS kyc_status
       FROM provider_profiles p
       JOIN users u ON u.id = p.user_id
       WHERE u.public_id = ?`,
      [req.params.publicId],
    );
    if (!provider) throw AppError.notFound('Prestataire introuvable');

    // Un compte sans provider.view_all ne peut consulter que les prestataires
    // dont le KYC est validé et le compte actif.
    const canViewAll = req.auth?.permissions?.has('provider.view_all');
    const isClientAccount = ['individual', 'company'].includes(req.auth?.accountType ?? '');
    if (!canViewAll || isClientAccount) {
      if (provider.status !== 'active') throw AppError.notFound('Prestataire introuvable');
      if (provider.kyc_status !== 'approved') throw AppError.notFound('Prestataire introuvable');
    }

    const providerProfileId = Number(provider.profile_id ?? 0);
    const specialties = providerProfileId
      ? await query<{ id: number; name: string; slug: string; parent_name: string | null }[]>(
          `SELECT c.id, c.name, c.slug, pc.name AS parent_name
           FROM provider_specialties ps
           JOIN service_categories c ON c.id = ps.category_id
           LEFT JOIN service_categories pc ON pc.id = c.parent_id
           WHERE ps.provider_id = ?
           ORDER BY c.name`,
          [providerProfileId],
        )
      : [];
    const areas = providerProfileId
      ? await query<{ area_name: string }[]>(
          'SELECT area_name FROM provider_service_areas WHERE provider_id = ? ORDER BY area_name',
          [providerProfileId],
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
      professional: readProfessional(provider.profile_details),
      extraSkills: readExtraSkills(provider.profile_details),
      payoutMtnNumber: (provider.payout_mtn_number as string | null) ?? null,
      payoutAirtelNumber: (provider.payout_airtel_number as string | null) ?? null,
      address: (provider.address as string | null) ?? null,
      city: (provider.city as string | null) ?? null,
      zone: (provider.zone as string | null) ?? null,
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

/* ---------- Réalisations (photos) ---------- */
providersRouter.get('/me/realizations', authenticate, async (req, res) => {
  const auth = req.auth!;
  const profile = await queryOne<{ id: number }>('SELECT id FROM provider_profiles WHERE user_id = ?', [auth.id]);
  if (!profile) throw AppError.notFound('Profil prestataire introuvable');
  const rows = await query(
    `SELECT r.id, r.title, r.description, r.created_at, f.public_id AS photo_public_id
     FROM provider_realizations r LEFT JOIN stored_files f ON f.id = r.photo_file_id
     WHERE r.provider_profile_id = ? ORDER BY r.id DESC`,
    [profile.id],
  );
  ok(res, {
    realizations: rows.map((r: any) => ({
      id: Number(r.id),
      title: String(r.title),
      description: r.description ? String(r.description) : null,
      photoFileId: r.photo_public_id ? String(r.photo_public_id) : null,
      createdAt: r.created_at,
    })),
  });
});

providersRouter.post(
  '/me/realizations',
  authenticate,
  avatarUpload.single('file'),
  async (req, res) => {
    const auth = req.auth!;
    const title = String(req.body?.title ?? '').trim();
    if (!title) throw AppError.badRequest('Titre obligatoire');
    const description = req.body?.description ? String(req.body.description).trim().slice(0, 500) : null;
    const profile = await queryOne<{ id: number }>('SELECT id FROM provider_profiles WHERE user_id = ?', [auth.id]);
    if (!profile) throw AppError.notFound('Profil prestataire introuvable');
    const countRow = await queryOne<{ c: number }>('SELECT COUNT(*) AS c FROM provider_realizations WHERE provider_profile_id = ?', [profile.id]);
    if (Number(countRow?.c ?? 0) >= 8) throw AppError.badRequest('Maximum 8 réalisations');
    let fileId: number | null = null;
    let photoPublicId: string | null = null;
    if (req.file) {
      const fid = await registerUploadedFile(auth.id, 'provider_realization', req.file);
      const fileRow = await queryOne<{ id: number; public_id: string }>('SELECT id, public_id FROM stored_files WHERE public_id = ?', [fid]);
      fileId = fileRow?.id ?? null;
      photoPublicId = fileRow?.public_id ?? fid;
    }
    const result = await execute(
      null,
      'INSERT INTO provider_realizations (provider_profile_id, title, description, photo_file_id) VALUES (?, ?, ?, ?)',
      [profile.id, title, description, fileId],
    );
    ok(res, { id: result.insertId, title, description, photoFileId: photoPublicId });
  },
);

providersRouter.delete('/me/realizations/:id', authenticate, async (req, res) => {
  const auth = req.auth!;
  const profile = await queryOne<{ id: number }>('SELECT id FROM provider_profiles WHERE user_id = ?', [auth.id]);
  if (!profile) throw AppError.notFound('Profil prestataire introuvable');
  await execute(null, 'DELETE FROM provider_realizations WHERE id = ? AND provider_profile_id = ?', [req.params.id, profile.id]);
  ok(res, { deleted: true });
});

// Servir la photo d'une réalisation (public)
providersRouter.get('/realizations/:id/photo', async (req, res) => {
  const row = await queryOne<{ storage_path: string; mime_type: string }>(
    `SELECT f.storage_path, f.mime_type
     FROM provider_realizations r JOIN stored_files f ON f.id = r.photo_file_id
     WHERE r.id = ?`,
    [req.params.id],
  );
  if (!row) throw AppError.notFound('Photo introuvable');
  const abs = path.resolve(process.cwd(), process.env.STORAGE_DIR ?? './storage', row.storage_path);
  if (!fs.existsSync(abs)) throw AppError.notFound('Photo introuvable');
  res.setHeader('Content-Type', row.mime_type || 'application/octet-stream');
  res.sendFile(abs);
});
