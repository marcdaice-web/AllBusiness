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
  // Base MySQL managée externe (Render n'héberge pas MySQL) : activer TLS si l'hébergeur l'exige.
  DB_SSL: z.enum(['true', 'false']).default('false'),
  TEST_DB_NAME: z.string().default('all_business_test'),
  JWT_SECRET: z.string().min(16).default('dev-only-secret-change-me'),
  JWT_EXPIRES_IN: z.string().default('8h'),
  DEFAULT_COMMISSION_RATE_PCT: z.coerce.number().default(5),
  DEFAULT_DUAL_VALIDATION_THRESHOLD: z.coerce.number().default(500000),
  OTP_CHANNEL: z.enum(['sms', 'email', 'log']).default('log'),
  MAIL_CHANNEL: z.enum(['smtp', 'log']).default('log'),
  SMS_CHANNEL: z.string().default('log'),
  SMTP_HOST: z.string().default(''),
  SMTP_PORT: z.coerce.number().default(587),
  SMTP_SECURE: z.string().default('false'),
  SMTP_USER: z.string().default(''),
  SMTP_PASS: z.string().default(''),
  STORAGE_DIR: z.string().default('./storage'),
  // Origines autorisées par CORS (séparées par des virgules). En mono-serveur,
  // l'interface est servie par la même origine : renseigner l'URL publique.
  CORS_ORIGIN: z.string().default(''),
  // Répertoire du frontend compilé (vide = détection automatique).
  FRONTEND_DIST: z.string().default(''),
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

const data = parsed.data;

// Garde-fous de production : un démarrage avec un secret de développement ou
// sans origine publique doit échouer explicitement plutôt que d'exposer l'API.
if (data.NODE_ENV === 'production') {
  const problems: string[] = [];
  if (data.JWT_SECRET === 'dev-only-secret-change-me' || data.JWT_SECRET.length < 32) {
    problems.push('JWT_SECRET (32 caractères minimum, différent du secret de développement)');
  }
  if (!/^https?:\/\//.test(data.PUBLIC_APP_URL)) problems.push('PUBLIC_APP_URL (URL http/https)');
  if (!data.CORS_ORIGIN.trim()) problems.push('CORS_ORIGIN (URL publique de l\'interface)');
  if (problems.length > 0) {
    throw new Error(`Configuration de production invalide — variables: ${problems.join(', ')}`);
  }
}

export const env = data;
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
