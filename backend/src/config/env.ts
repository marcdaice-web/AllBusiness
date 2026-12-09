import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

// Chargement simple du .env backend (sans dépendance externe).
const here = path.dirname(fileURLToPath(import.meta.url));
const envFile = path.resolve(here, '../../.env');
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
  }
}

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(4000),
  DB_HOST: z.string().default('127.0.0.1'),
  DB_PORT: z.coerce.number().default(3306),
  DB_USER: z.string().default('root'),
  DB_PASSWORD: z.string().default(''),
  DB_NAME: z.string().default('all_business'),
  TEST_DB_NAME: z.string().default('all_business_test'),
  JWT_SECRET: z.string().min(16).default('dev-only-secret-change-me'),
  JWT_EXPIRES_IN: z.string().default('8h'),
  DEFAULT_COMMISSION_RATE_PCT: z.coerce.number().default(5),
  DEFAULT_DUAL_VALIDATION_THRESHOLD: z.coerce.number().default(500000),
  OTP_CHANNEL: z.enum(['sms', 'email', 'log']).default('log'),
  STORAGE_DIR: z.string().default('./storage'),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().default(60000),
  RATE_LIMIT_MAX: z.coerce.number().default(300),
  // URL publique de l'interface (liens de vérification et QR des reçus).
  PUBLIC_APP_URL: z.string().default('https://allbusiness.cg'),
  // Secrets HMAC des webhooks opérateurs (§9.5). En production ils sont OBLIGATOIRES :
  // sans secret, le webhook de l'opérateur est refusé (fail-closed).
  MTN_WEBHOOK_SECRET: z.string().default(''),
  AIRTEL_WEBHOOK_SECRET: z.string().default(''),
  // Messagerie SentDM (SMS / WhatsApp / RCS) — secrets jamais versionnés.
  // Sans SENT_DM_API_KEY, aucun appel réseau n'est fait : les messages sont
  // journalisés côté serveur (statut « logged ») et rien n'est annoncé envoyé.
  SENT_DM_API_KEY: z.string().default(''),
  SENT_DM_WEBHOOK_SECRET: z.string().default(''),
  SENT_DM_TEMPLATE_NAME: z.string().default(''),
  SENT_DM_SENDER_ID: z.string().default(''),
  // Authentification Google (OAuth 2.0) — Client ID Web application.
  GOOGLE_CLIENT_ID: z.string().default(''),
  GOOGLE_CLIENT_SECRET: z.string().default(''),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  // Aucun secret réel n'est affiché : uniquement les clés fautives.
  const keys = parsed.error.issues.map((i) => i.path.join('.')).join(', ');
  throw new Error(`Configuration invalide dans backend/.env — variables: ${keys}`);
}

export const env = parsed.data;
export const isTest = env.NODE_ENV === 'test';
export const dbName = isTest ? env.TEST_DB_NAME : env.DB_NAME;

/** Secret HMAC du webhook d'un opérateur ; vide si non configuré (fail-closed). */
export function providerWebhookSecret(provider: 'mtn' | 'airtel'): string {
  // Lecture à l'appel (pas au chargement du module) : la valeur peut être posée
  // après l'initialisation (tests) ; absence/chaîne vide → refus systématique.
  const key = provider === 'mtn' ? 'MTN_WEBHOOK_SECRET' : 'AIRTEL_WEBHOOK_SECRET';
  return process.env[key] || '';
}
/** Un webhook sans secret configuré DOIT être refusé en production (fail-closed). */
export function requiresWebhookSecret(): boolean {
  return env.NODE_ENV === 'production';
}
