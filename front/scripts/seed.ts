// Applique database/seeds/*.sql (idempotents : INSERT IGNORE).
// Usage : npm run seed -- [nom_de_base]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';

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

const dbName = process.argv[2] || process.env.DB_NAME || 'all_business';

async function main(): Promise<void> {
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD ?? '',
    database: dbName,
    multipleStatements: true,
  });

  const dir = path.join(root, 'database', 'seeds');
  const order = [
    'roles.seed.sql',
    'permissions.seed.sql',
    'role-permissions.seed.sql',
    'catalog.seed.sql',
    'settings.seed.sql',
    'development-users.seed.sql',
  ];
  const files = [...order, ...fs.readdirSync(dir).filter((f) => f.endsWith('.sql') && !order.includes(f))];
  for (const file of files) {
    const p = path.join(dir, file);
    if (!fs.existsSync(p)) continue;
    const sql = fs.readFileSync(p, 'utf8');
    const statements = sql
      .split('\n')
      .filter((l) => !l.trim().startsWith('--'))
      .join('\n')
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean);
    for (const stmt of statements) await conn.query(stmt);
    console.log(`✓ seed ${file}`);
  }
  await conn.end();
  console.log(`Seeds appliqués sur "${dbName}".`);
}

main().catch((err) => {
  console.error('ERREUR SEED:', err.message);
  process.exit(1);
});
