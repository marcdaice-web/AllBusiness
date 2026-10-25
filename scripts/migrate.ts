// Applique database/migrations/*.sql dans l'ordre, puis database/seeds/*.sql (seed.ts).
// Usage : npm run migrate -- [nom_de_base]   (défaut : DB_NAME ou all_business)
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
loadEnvFile(path.join(root, 'backend', '.env'));
loadEnvFile(path.join(root, '.env'));

const dbName = process.argv[2] || process.env.DB_NAME || 'all_business';
const host = process.env.DB_HOST || '127.0.0.1';
const port = Number(process.env.DB_PORT || 3306);
const user = process.env.DB_USER || 'root';
const password = process.env.DB_PASSWORD ?? '';

function splitSql(sql: string): string[] {
  // Retire les commentaires --, gère les directives client DELIMITER
  // (les déclencheurs BEGIN…END contiennent des ';' internes).
  const statements: string[] = [];
  let delimiter = ';';
  let buffer = '';

  for (const rawLine of sql.split('\n')) {
    const line = rawLine.trim();
    if (line.startsWith('--')) continue;

    const delimMatch = line.match(/^DELIMITER\s+(\S+)/i);
    if (delimMatch) {
      if (buffer.trim()) statements.push(buffer.trim());
      buffer = '';
      delimiter = delimMatch[1];
      continue;
    }

    buffer += `${rawLine}\n`;
    let idx: number;
    while ((idx = buffer.indexOf(delimiter)) !== -1) {
      const stmt = buffer.slice(0, idx).trim();
      if (stmt) statements.push(stmt);
      buffer = buffer.slice(idx + delimiter.length);
    }
  }
  if (buffer.trim()) statements.push(buffer.trim());
  return statements.filter((s) => s.length > 0);
}

async function main(): Promise<void> {
  const conn = await mysql.createConnection({ host, port, user, password, multipleStatements: true });
  await conn.query(
    `CREATE DATABASE IF NOT EXISTS \`${dbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
  );
  await conn.changeUser({ database: dbName });
  await conn.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    name VARCHAR(190) NOT NULL PRIMARY KEY,
    applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`);

  const dir = path.join(root, 'database', 'migrations');
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
  for (const file of files) {
    const [rows] = await conn.query('SELECT 1 FROM schema_migrations WHERE name = ?', [file]);
    if ((rows as unknown[]).length > 0) {
      console.log(`= ${file} (déjà appliquée)`);
      continue;
    }
    const sql = fs.readFileSync(path.join(dir, file), 'utf8');
    const statements = splitSql(sql);
    for (const stmt of statements) {
      await conn.query(stmt);
    }
    await conn.query('INSERT INTO schema_migrations (name) VALUES (?)', [file]);
    console.log(`✓ ${file} (${statements.length} instructions)`);
  }
  await conn.end();
  console.log(`Migrations appliquées sur "${dbName}".`);
}

main().catch((err) => {
  console.error('ERREUR MIGRATION:', err.message);
  process.exit(1);
});
