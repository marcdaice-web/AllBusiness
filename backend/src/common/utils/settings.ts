import { env } from '../../config/env.js';
import { execute, query, queryOne } from '../../config/database.js';
import { AppError } from '../errors/app-error.js';
import { pctToBp } from './money.js';
import { audit } from './audit.js';

/**
 * Configuration centralisée (§3.7, §16) : les paramètres métier vivent
 * dans la table `settings`, jamais dispersés dans le code frontend/backend.
 */
let cache: Map<string, string> | null = null;
let cacheAt = 0;
const TTL_MS = 15_000;

async function loadCache(force = false): Promise<Map<string, string>> {
  if (!force && cache && Date.now() - cacheAt < TTL_MS) return cache;
  const rows = await query<{ key: string; value: string }[]>('SELECT `key`, value FROM settings');
  cache = new Map(rows.map((r) => [r.key, r.value]));
  cacheAt = Date.now();
  return cache;
}

export async function getSetting(key: string): Promise<string | null> {
  const map = await loadCache();
  return map.get(key) ?? null;
}

export async function getNumber(key: string, fallback: number): Promise<number> {
  const raw = await getSetting(key);
  if (raw === null) return fallback;
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

export async function getJson<T>(key: string, fallback: T): Promise<T> {
  const raw = await getSetting(key);
  if (raw === null) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

/** Taux de commission par défaut en points de base (500 = 5,00 %). */
export async function defaultCommissionBp(): Promise<number> {
  const pct = await getNumber('commission_rate_pct', env.DEFAULT_COMMISSION_RATE_PCT);
  return pctToBp(pct);
}

/** Seuil de double validation (FCFA). */
export async function dualValidationThreshold(): Promise<number> {
  return getNumber('dual_validation_threshold', env.DEFAULT_DUAL_VALIDATION_THRESHOLD);
}

/** Durée de confirmation après fin de prestation (heures, défaut 72). */
export async function closureDelayHours(): Promise<number> {
  return getNumber('closure_delay_hours', 72);
}

export async function allSettings(): Promise<
  { key: string; value: string; value_type: string; description: string | null }[]
> {
  return query(
    'SELECT `key`, value, value_type, description FROM settings ORDER BY `key`',
  );
}

const NUMBER_KEYS = new Set([
  'commission_rate_pct',
  'dual_validation_threshold',
  'deposit_required_pct',
  'closure_delay_hours',
  'otp.expiry_minutes',
]);

const ALLOWED_KEYS = new Set([
  'company.name',
  'company.email',
  'company.phone',
  'company.address',
  'company.currency',
  'company.timezone',
  'company.locale',
  'company.logo',
  'commission_rate_pct',
  'dual_validation_threshold',
  'deposit_required_pct',
  'closure_delay_hours',
  'payment.methods.enabled',
  'notification.channels',
  'otp.expiry_minutes',
  'kyc.provider_documents',
  'kyc.company_documents',
  'receipt.footer',
  'provider.eligibility.require_kyc',
  'ads.pricing',
  'mtn_money_number',
  'airtel_money_number',
  'payment_instructions',
  'tracking.config',
]);

/**
 * Mise à jour d'un paramètre (§16) : journalisée avec l'utilisateur,
 * la date, l'ancienne et la nouvelle valeur.
 */
export async function updateSetting(
  key: string,
  value: string,
  actor: { id: number; publicId: string },
): Promise<void> {
  if (!ALLOWED_KEYS.has(key)) {
    throw AppError.badRequest(`Paramètre non modifiable: ${key}`);
  }
  if (NUMBER_KEYS.has(key) && !Number.isFinite(Number(value))) {
    throw AppError.validation(`Le paramètre ${key} doit être numérique`);
  }
  const before = await queryOne<{ value: string }>('SELECT value FROM settings WHERE `key` = ?', [key]);
  if (!before) throw AppError.notFound(`Paramètre introuvable: ${key}`);
  await execute(null, 'UPDATE settings SET value = ?, updated_by = ? WHERE `key` = ?', [
    value,
    actor.id,
    key,
  ]);
  await audit({
    actorId: actor.id,
    actorLabel: actor.publicId,
    action: 'settings.update',
    entityType: 'setting',
    entityId: key,
    context: { previousValue: before.value, newValue: value },
  });
  await loadCache(true);
}

/** Réinitialise le cache (tests). */
export function resetSettingsCache(): void {
  cache = null;
  cacheAt = 0;
}
