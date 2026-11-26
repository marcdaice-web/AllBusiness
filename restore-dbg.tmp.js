/* Restauration v2 des accents/caractères supprimés.
 * Phase 1 : réalignement ligne à ligne avec la version HEAD intacte (restaure l'exact texte original).
 * Phase 2 : dictionnaire restreint aux COMMENTAIRES et CHAÎNES des sources saines,
 *           appliqué aux lignes neuves/modifiées (texte visible).
 * Phase 3 : rapport des lignes encore suspectes pour relecture manuelle.
 */
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const ROOT = __dirname;
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', '.imgtmp', '.agents']);
const TEXT_EXT = new Set(['.ts', '.tsx', '.css', '.html', '.md', '.txt', '.sql']);

const DAMAGED = [
  'frontend/src/App.tsx',
  'frontend/src/main.tsx',
  'frontend/src/api/client.ts',
  'frontend/src/api/endpoints.ts',
  'frontend/src/app/router.tsx',
  'frontend/src/common/format.ts',
  'frontend/src/components/layout/DashboardLayout.tsx',
  'frontend/src/features/admin/SettingsPage.tsx',
  'frontend/src/features/admin/UsersPage.tsx',
  'frontend/src/features/dashboard/DashboardPage.tsx',
  'frontend/src/features/dashboard/SupportPage.tsx',
  'frontend/src/features/finance/FinancePage.tsx',
  'frontend/src/features/missions/MissionsPage.tsx',
  'frontend/src/features/payments/PaymentsPage.tsx',
  'frontend/src/features/payments/PayoutsPage.tsx',
  'frontend/src/features/receipts/ReceiptVerifyPage.tsx',
  'frontend/src/features/receipts/ReceiptsPage.tsx',
  'frontend/src/features/requests/RequestDetailPage.tsx',
  'frontend/src/features/requests/RequestsPage.tsx',
];

const NON_ASCII = /[^\x00-\x7F]/;
const WORD_RE = /[A-Za-zÀ-ÿŒœÆæ]+(?:['\u2019][A-Za-zÀ-ÿŒœÆæ]+)*/g;

function normalize(s) {
  return s
    .replace(/\u2014/g, '--')
    .replace(/\u2013/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u2019/g, "'")
    .replace(/\u00ab|\u00bb/g, '')
    .replace(/\u00a0/g, ' ')
    .replace(/[^\x00-\x7F]/g, (c) => c.normalize('NFD').replace(/[\u0300-\u036f]/g, ''));
}

function walk(dir, out) {
  for (const name of fs.readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const full = path.join(dir, name);
    let st;
    try { st = fs.statSync(full); } catch { continue; }
    if (st.isDirectory()) walk(full, out);
    else if (TEXT_EXT.has(path.extname(name))) out.push(full);
  }
}

function segments(text) {
  // commentaires + chaînes (simple, suffisant pour du texte)
  const out = [];
  const re = /\/\/[^\n]*|\/\*[\s\S]*?\*\/|'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/g;
  let m;
  while ((m = re.exec(text))) out.push(m[0]);
  return out;
}

// ---------- Phase 1 : réalignement HEAD -------------------------------------
function lcsAlign(a, b) {
  // a = lignes normalisées HEAD, b = lignes normalisées travail
  const n = a.length, m = b.length;
  if (n * m > 40_000_000) return null;
  const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const ops = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) { ops.push(['=', i, j]); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) { ops.push('-', i, null); i++; }
    else { ops.push('+', null, j); j++; }
  }
  while (i < n) { ops.push('-', i, null); i++; }
  while (j < m) { ops.push('+', null, j); j++; }
  return ops;
}

function restoreHead(rel) {
  let head;
  try {
    head = execSync(`git show HEAD:${JSON.stringify(rel).replace(/"/g, '\\"')}`, {
      cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['pipe', 'pipe', 'pipe'],
    });
  } catch {
    head = execSync(`git show "HEAD:${rel}"`, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  }
  const work = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  const hLines = head.split('\n');
  const wLines = work.split('\n');
  const ops = lcsAlign(hLines.map(normalize), wLines.map(normalize));
  if (!ops) { console.log(`! LCS trop grand pour ${rel} (${hLines.length}x${wLines.length})`); return { text: work, restored: 0, changedIdx: [] }; }

  // Construit la sortie : lignes '=' prennent la version HEAD (accentuée),
  // lignes '+' gardent la version travail.
  const out = [];
  const changedIdx = [];
  let restored = 0;
  let pending = [];
  console.log("DBG", rel, typeof ops, Array.isArray(ops), JSON.stringify(ops).slice(0,120)); for (const [op, hi, wi] of ops) {
    if (op === '=') {
      if (hLines[hi] !== wLines[wi]) restored++;
      out.push(hLines[hi]);
    } else if (op === '+') {
      out.push(wLines[wi]);
      changedIdx.push(out.length - 1);
    } else {
      // '-' : suppression HEAD (lignes retirées dans le travail) -> ignorée
      pending.push(hi);
    }
  }
  // Les blocs '-' juste avant/après un '+' sont des remplacements :
  // on garde le travail mais on signale pour relecture.
  return { text: out.join('\n'), restored, changedIdx };
}

// ---------- Phase 2 : dictionnaire commentaires/chaînes ---------------------
function buildDict() {
  const files = [];
  walk(ROOT, files);
  const map = new Map();
  const ascii = new Set();
  for (const file of files) {
    const rel = path.relative(ROOT, file).replace(/\\/g, '/');
    if (DAMAGED.includes(rel)) continue;
    if (rel === 'restore-accents.tmp.js') continue;
    let text;
    try { text = fs.readFileSync(file, 'utf8'); } catch { continue; }
    if (!NON_ASCII.test(text)) continue;
    const segs = segments(text);
    for (const seg of segs) {
      let m;
      const re = new RegExp(WORD_RE.source, 'g');
      while ((m = re.exec(seg))) {
        const w = m[0];
        if (NON_ASCII.test(w)) {
          const key = normalize(w).toLowerCase();
          if (key.length < 4) continue;
          const cur = map.get(key);
          if (!cur) map.set(key, { forms: new Set([w.toLowerCase()]), sample: w });
          else cur.forms.add(w.toLowerCase());
        } else ascii.add(w.toLowerCase());
      }
    }
  }
  const dict = new Map();
  const amb = [];
  for (const [k, v] of map) {
    if (v.forms.size > 1) { amb.push(k); continue; }
    if (ascii.has(k)) { amb.push(k); continue; }
    dict.set(k, v.sample);
  }
  return { dict, amb };
}

function matchCase(src, model) {
  if (src === src.toUpperCase() && src.length > 1) return model.toUpperCase();
  if (src[0] === src[0].toUpperCase()) return model[0].toUpperCase() + model.slice(1);
  return model;
}

function applyDictInSegments(text, dict) {
  let n = 0;
  const out = text.replace(
    /\/\/[^\n]*|\/\*[\s\S]*?\*\/|'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/g,
    (seg) => seg.replace(new RegExp(WORD_RE.source, 'g'), (w) => {
      const rep = dict.get(w.toLowerCase());
      if (!rep) return w;
      const r = matchCase(w, rep);
      if (r !== w) n++;
      return r;
    })
  );
  return { text: out, n };
}

// ---------- Exécution -------------------------------------------------------
const { dict, amb } = buildDict();
console.log(`Dictionnaire: ${dict.size} entrées (commentaires/chaînes), ${amb.length} ambigües ignorées`);

let total = 0;
const lines = [];
for (const rel of DAMAGED) {
  const p1 = restoreHead(rel);
  const p2 = applyDictInSegments(p1.text, dict);
  if (p1.restored > 0 || p2.n > 0) {
    fs.writeFileSync(path.join(ROOT, rel), p2.text, 'utf8');
    total += p1.restored + p2.n;
    lines.push(`${rel}: ${p1.restored} ligne(s) réalignée(s) + ${p2.n} mot(s) via dictionnaire`);
  }
}
console.log(lines.join('\n'));
console.log(`TOTAL: ${total} correction(s)`);

// ---------- Phase 3 : rapport de relecture ---------------------------------
console.log('\n--- Lignes encore suspectes (texte visible probablement strippé) ---');
const SUSPECT = /(cration|Rfrence|prcis|chou|Cre le|Dtail|Paramtres|fonctionnalit|demande\(|expedie|deja|apres|etre|acces|echange|etat |histrique|utilisteur|informati|connexi|validati|notificati|envoi|pi ce|he ur)/;
const report = [];
for (const rel of DAMAGED) {
  const txt = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  txt.split('\n').forEach((l, i) => {
    if (SUSPECT.test(l) && !NON_ASCII.test(l)) report.push(`${rel}:${i + 1}: ${l.trim().slice(0, 160)}`);
  });
}
console.log(report.length ? report.join('\n') : '(aucune)');
console.log(`\nAmbigües: ${amb.slice(0, 60).join(', ')}`);
