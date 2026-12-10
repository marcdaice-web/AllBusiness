// Sauvegarde de la base de données (§4.14 — maintenance) :
//   npm run backup   → storage/backups/all_business_AAAAMMJJ-HHMMSS.sql.gz
// Le dump est produit par mysqldump (single-transaction, triggers et routines inclus),
// compressé, puis contrôlé (taille et en-tête SQL) avant annonce du succès.
import { spawn } from 'node:child_process';
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Lecture minimaliste de ../backend/.env (aucune dépendance externe). */
function loadBackendEnv(): Record<string, string> {
  const file = path.resolve(root, '..', 'backend', '.env');
  const out: Record<string, string> = {};
  if (!existsSync(file)) return out;
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/i.exec(line);
    if (m) out[m[1]] = m[2];
  }
  return out;
}

function stamp(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

async function main(): Promise<void> {
  const env = loadBackendEnv();
  const host = env.DB_HOST ?? '127.0.0.1';
  const port = env.DB_PORT ?? '3306';
  const user = env.DB_USER ?? 'root';
  const dbName = env.DB_NAME ?? 'all_business';

  const outDir = path.resolve('storage/backups');
  mkdirSync(outDir, { recursive: true });
  const outFile = path.join(outDir, `all_business_${stamp()}.sql.gz`);

  const args = [
    `--host=${host}`,
    `--port=${port}`,
    `--user=${user}`,
    ...(env.DB_PASSWORD ? [`--password=${env.DB_PASSWORD}`] : []),
    '--single-transaction',
    '--routines',
    '--triggers',
    '--no-tablespaces',
    dbName,
  ];

  console.log(`[backup] ${dbName} @ ${host}:${port} → ${outFile}`);

  await new Promise<void>((resolve, reject) => {
    const child = spawn('mysqldump', args, { stdio: ['ignore', 'pipe', 'pipe'] });
    const gzip = zlib.createGzip();
    const out = createWriteStream(outFile);
    let stderr = '';
    child.stderr.on('data', (c: Buffer) => { stderr += c.toString(); });
    child.on('error', (err) => reject(new Error(`mysqldump introuvable : ${err.message}`)));
    child.stdout.pipe(gzip).pipe(out);
    child.on('close', (code) => {
      if (code !== 0) reject(new Error(`mysqldump a échoué (code ${code}) : ${stderr.slice(0, 400)}`));
      else out.end(() => resolve());
    });
    out.on('error', reject);
  });

  // Contrôle : archive non vide et contenu SQL réellement gunzipppable.
  const size = statSync(outFile).size;
  if (size < 512) throw new Error('Sauvegarde suspecte : fichier quasi vide');
  const head = await new Promise<string>((resolve, reject) => {
    const chunks: Buffer[] = [];
    createReadStream(outFile)
      .pipe(zlib.createGunzip())
      .on('data', (c: Buffer) => { chunks.push(c); const s = Buffer.concat(chunks).toString('utf8'); if (s.length > 400) resolve(s); })
      .on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
      .on('error', reject);
  });
  if (!/CREATE TABLE|INSERT INTO/i.test(head)) throw new Error('Sauvegarde invalide : aucun SQL reconnu');

  console.log(`[backup] OK — ${(size / 1024).toFixed(0)} Ko compressés, contenu SQL vérifié.`);
  console.log(`[backup] Restauration : gunzip -c "${outFile}" | mysql -u ${user} ${dbName}_restore`);
}

main().catch((err: unknown) => {
  console.error(`[backup] ÉCHEC — ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
