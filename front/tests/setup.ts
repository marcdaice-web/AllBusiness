// Setup des tests d'intégration : base all_business_test recréée à chaque exécution.
// Les tests tournent contre MySQL réel (Supertest + Vitest), jamais contre un mock.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';

const TSX_CLI = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'node_modules', 'tsx', 'dist', 'cli.mjs');
function runTsx(script: string, db: string): void {
  // Appel direct du binaire tsx via node : fonctionne partout, sans shell intermédiaire.
  execFileSync(process.execPath, [TSX_CLI, script, db], { cwd: root, stdio: 'pipe' });
}

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');

function loadEnvFile(p: string): void {
  if (!fs.existsSync(p)) return;
  for (const line of fs.readFileSync(p, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
  }
}
loadEnvFile(path.resolve(root, '..', 'backend', '.env'));
loadEnvFile(path.join(root, '.env'));

process.env.NODE_ENV = 'test';
process.env.OTP_CHANNEL = 'log';
process.env.MAIL_CHANNEL = 'log';
process.env.SMS_CHANNEL = 'log';
// Secrets webhook de test : mêmes règles HMAC que la production mais connues de la suite.
// `||` plutôt que `??=` : un .env peut définir la variable à chaîne vide, à remplacer aussi.
process.env.MTN_WEBHOOK_SECRET = process.env.MTN_WEBHOOK_SECRET || 'test-mtn-webhook-secret-0123456789';
process.env.AIRTEL_WEBHOOK_SECRET = process.env.AIRTEL_WEBHOOK_SECRET || 'test-airtel-webhook-secret-0987654321';
// Messagerie SentDM (§14) : AUCUN appel réseau en test — mode journalisation
// (canal non configuré) + webhook signé avec une clé HMAC connue de la suite.
process.env.SENT_DM_API_KEY = '';
process.env.SENT_DM_TEMPLATE_NAME = '';
process.env.SENT_DM_WEBHOOK_SECRET =
  process.env.SENT_DM_WEBHOOK_SECRET || `whsec_${Buffer.from('test-sentdm-secret-0123456789').toString('base64')}`;

const host = process.env.DB_HOST || '127.0.0.1';
const port = Number(process.env.DB_PORT || 3306);
const user = process.env.DB_USER || 'root';
const password = process.env.DB_PASSWORD ?? '';
const testDb = process.env.TEST_DB_NAME || 'all_business_test';

export async function setupTestDatabase(): Promise<void> {
  const conn = await mysql.createConnection({ host, port, user, password, multipleStatements: true });
  await conn.query(`DROP DATABASE IF EXISTS \`${testDb}\``);
  await conn.query(`CREATE DATABASE \`${testDb}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await conn.end();

  // Réutilise les scripts officiels : les tests valident le MÊME schéma que la prod.
  runTsx('scripts/migrate.ts', testDb);
  runTsx('scripts/seed.ts', testDb);
}

export async function teardownTestDatabase(): Promise<void> {
      const { pool } = await import('../../backend/src/config/database.js');
    await pool.end();
}

/** Nettoyage entre les suites : tables opérationnelles remises à zéro, référentiel conservé. */
export async function truncateOperational(): Promise<void> {
  const { pool } = await import('../../backend/src/config/database.js');
  await pool.query('SET FOREIGN_KEY_CHECKS = 0');
  for (const t of [
    'payments', 'payment_validations', 'payment_provider_events', 'payment_schedules',
    'commissions', 'payouts', 'refunds', 'journal_lines', 'journal_entries',
    'receipts', 'receipt_cancellations', 'missions', 'mission_orders', 'mission_status_history',
    'mission_evidences', 'mission_dependencies', 'service_requests', 'request_status_history',
    'kyc_cases', 'kyc_documents', 'kyc_case_events', 'stored_files',
    'support_tickets', 'conversations', 'conversation_participants', 'messages',
    'notifications', 'notification_attempts', 'audit_logs', 'reconciliations', 'finance_transfers',
    'users', 'user_roles', 'sessions', 'otp_codes', 'login_attempts', 'provider_profiles',
    'provider_specialties', 'provider_service_areas', 'sequence_counters',
  ]) {
    try {
      await pool.query(`DELETE FROM \`${t}\``);
    } catch {
      /* table absente ou contrainte : ignoré */
    }
  }
  await pool.query('SET FOREIGN_KEY_CHECKS = 1');
}
