// Applique database/migrations/*.sql dans l'ordre, puis database/seeds/*.sql (seed.ts).
// Usage : npm run migrate -- [nom_de_base]   (défaut : DB_NAME ou all_business)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';
import { dbConnectionOptions } from './db-connection';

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

function splitSql(sql: string): string[] {
  // Retire les commentaires --, gère les directives client DELIMITER
  // (les déclencheurs BEGIN…END contiennent des ';' internes).
  /** Découpe sur le délimiteur UNIQUEMENT hors chaînes et commentaires :
   *  les valeurs JSON du modèle d'ordre de mission contiennent des « ; » qui
   *  coupaient la requête au milieu d'une chaîne. */
  const splitOutsideQuotes = (text: string, delim: string): { parts: string[]; rest: string } => {
    const parts: string[] = [];
    let start = 0;
    let i = 0;
    let quote: string | null = null;

    while (i < text.length) {
      const ch = text[i];
      if (quote) {
        if (ch === '\\' && quote !== '`') { i += 2; continue; }
        if (ch === quote) {
          if (text[i + 1] === quote) { i += 2; continue; }
          quote = null;
        }
        i += 1;
        continue;
      }
      if (ch === "'" || ch === '"' || ch === '`') { quote = ch; i += 1; continue; }
      if (ch === '-' && text[i + 1] === '-' && (i + 2 >= text.length || /\s/.test(text[i + 2]))) {
        const nl = text.indexOf('\n', i);
        i = nl === -1 ? text.length : nl + 1;
        continue;
      }
      if (ch === '#') {
        const nl = text.indexOf('\n', i);
        i = nl === -1 ? text.length : nl + 1;
        continue;
      }
      if (ch === '/' && text[i + 1] === '*') {
        const end = text.indexOf('*/', i + 2);
        i = end === -1 ? text.length : end + 2;
        continue;
      }
      if (text.startsWith(delim, i)) {
        const stmt = text.slice(start, i).trim();
        if (stmt) parts.push(stmt);
        i += delim.length;
        start = i;
        continue;
      }
      i += 1;
    }
    return { parts, rest: text.slice(start) };
  };

  const statements: string[] = [];
  let delimiter = ';';
  let buffer = '';

  for (const rawLine of sql.split('\n')) {
    const line = rawLine.trim();
    if (line.startsWith('--')) continue;

    const delimMatch = line.match(/^DELIMITER\s+(\S+)/i);
    if (delimMatch) {
      const flushed = splitOutsideQuotes(buffer, delimiter);
      statements.push(...flushed.parts);
      if (flushed.rest.trim()) statements.push(flushed.rest.trim());
      buffer = '';
      delimiter = delimMatch[1];
      continue;
    }

    buffer += `${rawLine}\n`;
    const { parts, rest } = splitOutsideQuotes(buffer, delimiter);
    statements.push(...parts);
    buffer = rest;
  }
  if (buffer.trim()) statements.push(buffer.trim());
  return statements.filter((s) => s.length > 0);
}

async function main(): Promise<void> {
  const conn = await mysql.createConnection(
    dbConnectionOptions({ multipleStatements: true }),
  );
  // Certains hébergeurs managés interdisent CREATE DATABASE à l'utilisateur
  // applicatif : si la base existe déjà, on continue (changeUser échouera
  // explicitement si elle est réellement absente).
  try {
    await conn.query(
      `CREATE DATABASE IF NOT EXISTS \`${dbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
    );
  } catch (err) {
    console.warn(
      `AVERTISSEMENT: création de la base "${dbName}" ignorée (${(err as Error).message})`,
    );
  }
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
