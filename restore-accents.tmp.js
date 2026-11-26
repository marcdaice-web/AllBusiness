/* Restauration v3 des accents/caractères supprimés (corruption = SUPPRESSION des non-ASCII).
 * Phase 1 : réalignement ligne à ligne sur la version HEAD intacte (fichiers suivis modifiés).
 * Phase 2 : dictionnaire (commentaires + chaînes des sources saines) appliqué à TOUS les fichiers.
 *           Clés construites par SUPPRESSION : quasi uniques, donc sûres.
 * Phase 3 : rapport des lignes encore suspectes pour relecture manuelle.
 */
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const ROOT = __dirname;
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', '.imgtmp', '.agents']);
const TEXT_EXT = new Set(['.ts', '.tsx', '.css', '.html']);
const SRC_DIRS = ['frontend/src', 'frontend/index.html'];

const NON_ASCII = /[^\x00-\x7F]/;
const WORD_RE = /[A-Za-zÀ-ÿŒœÆæ]+(?:['\u2019][A-Za-zÀ-ÿŒœÆæ]+)*/g;
const SEG_RE = /\/\/[^\n]*|\/\*[\s\S]*?\*\/|'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/g;

function normalize(s) {
  return s
    .replace(/\u2014/g, '--')
    .replace(/\u2013/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/\u00a0/g, ' ')
    .replace(/[^\x00-\x7F]/g, '');
}

function walk(dir, out) {
  if (!fs.existsSync(dir)) return;
  if (fs.statSync(dir).isDirectory() && !fs.readdirSync(dir)) return;
  for (const name of fs.readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const full = path.join(dir, name);
    let st;
    try { st = fs.statSync(full); } catch { continue; }
    if (st.isDirectory()) walk(full, out);
    else if (TEXT_EXT.has(path.extname(name))) out.push(full);
  }
}

// ---------- Phase 1 : réalignement HEAD -------------------------------------
function lcsAlign(a, b) {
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
    else if (dp[i + 1][j] >= dp[i][j + 1]) { ops.push(['-', i, null]); i++; }
    else { ops.push(['+', null, j]); j++; }
  }
  while (i < n) { ops.push(['-', i, null]); i++; }
  while (j < m) { ops.push(['+', null, j]); j++; }
  return ops;
}

function restoreHead(rel) {
  let head;
  try {
    head = execSync(`git show "HEAD:${rel}"`, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  } catch { return { text: null, restored: 0 }; }
  const work = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  const hLines = head.split('\n');
  const wLines = work.split('\n');
  const ops = lcsAlign(hLines.map(normalize), wLines.map(normalize));
  if (!ops) return { text: null, restored: 0 };
  const out = [];
  let restored = 0;
  for (const [op, hi, wi] of ops) {
    if (op === '=') {
      if (hLines[hi] !== wLines[wi]) restored++;
      out.push(hLines[hi]);
    } else if (op === '+') out.push(wLines[wi]);
  }
  return { text: out.join('\n'), restored };
}

// ---------- Phase 2 : dictionnaire -----------------------------------------
// Sources SAINES = blobs HEAD de tous les fichiers suivis (l'état d'origine intact),
// + fichiers non suivis qui contiennent déjà des accents. Les fichiers corrompus
// (sans aucun caractère non ASCII) sont EXCLUS des sources pour ne pas empoisonner
// les clés avec leurs formes déjà détruites.
function buildDict() {
  const tracked = [];
  try {
    tracked.push(...execSync('git ls-files', { cwd: ROOT, encoding: 'utf8' }).split(/\r?\n/).filter(Boolean));
  } catch (e) { console.log('git ls-files en echec:', e.message.slice(0, 200)); }
  console.log(`tracked=${tracked.length}`);
  const all = [];
  walk(path.join(ROOT, 'frontend'), all);
  for (const d of ['backend/src', 'shared/src', 'tests', 'docs']) walk(path.join(ROOT, d), all);
  for (const extra of ['README.md']) {
    const p = path.join(ROOT, extra);
    if (fs.existsSync(p)) all.push(p);
  }
  const rel = (f) => path.relative(ROOT, f).replace(/\\/g, '/');
  const headText = (r) => {
    if (!tracked.includes(r)) return null;
    try { return execSync(`git show "HEAD:${r}"`, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }); }
    catch { return null; }
  };

  // --- 1. clés de détection : formes supprimées issues des seuls blobs HEAD ---
  const keysHead = new Set();
  const bump = (w) => {
    const key = normalize(w).toLowerCase();
    if (key.length >= 3 && key !== w.toLowerCase()) keysHead.add(key);
  };
  for (const file of all) {
    const t = headText(rel(file));
    if (!t) continue;
    let m; const re = new RegExp(WORD_RE.source, 'g');
    while ((m = re.exec(t))) bump(m[0]);
  }

  // --- 2. fichiers corrompus = contiennent au moins une telle forme ---
  console.log(`keysHead: ${keysHead.size}, contient 'dconnexion'=${keysHead.has('dconnexion')}, 'paramtres'=${keysHead.has('paramtres')}`);
  const corrupted = new Set();
  for (const file of all) {
    const r = rel(file);
    if (r === 'restore-accents.tmp.js') continue;
    let text; try { text = fs.readFileSync(file, 'utf8'); } catch { continue; }
    let m; const re = new RegExp(WORD_RE.source, 'g');
    while ((m = re.exec(text))) {
      if (keysHead.has(m[0].toLowerCase())) { corrupted.add(r); break; }
    }
  }

  // --- 3. sources saines = blobs HEAD + fichiers non suivis NON corrompus ---
  const map = new Map();
  const ascii = new Set();
  for (const file of all) {
    const r = rel(file);
    if (r === 'restore-accents.tmp.js') continue;
    let text = headText(r);
    if (text === null) {
      if (corrupted.has(r)) continue;
      try { text = fs.readFileSync(file, 'utf8'); } catch { continue; }
    }
    let m; const re = new RegExp(WORD_RE.source, 'g');
    while ((m = re.exec(text))) {
      const w = m[0];
      if (NON_ASCII.test(w)) {
        const key = normalize(w).toLowerCase();
        if (key.length < 3 || key === w.toLowerCase()) continue;
        const cur = map.get(key);
        if (!cur) map.set(key, { forms: new Set([w.toLowerCase()]), sample: w });
        else cur.forms.add(w.toLowerCase());
      } else ascii.add(w.toLowerCase());
    }
  }
  const dict = new Map();
  const amb = [];
  for (const [k, v] of map) {
    if (v.forms.size > 1 || ascii.has(k)) { amb.push(k); continue; }
    dict.set(k, v.sample);
  }
  console.log(`debug: dict a 'dconnexion'=${dict.has('dconnexion')} amb contient 'dconnexion'=${amb.includes('dconnexion')} ascii contient 'dconnexion'=${ascii.has('dconnexion')}`);
  return { dict, amb, corrupted: [...corrupted] };
}

function matchCase(src, model) {
  if (src === src.toUpperCase() && src.length > 1) return model.toUpperCase();
  if (src[0] === src[0].toUpperCase()) return model[0].toUpperCase() + model.slice(1);
  return model[0].toLowerCase() + model.slice(1);
}

function applyDict(text, dict) {
  let n = 0;
  const out = text.replace(new RegExp(WORD_RE.source, 'g'), (w) => {
    const rep = dict.get(w.toLowerCase());
    if (!rep) return w;
    const r = matchCase(w, rep);
    if (r !== w) n++;
    return r;
  });
  return { text: out, n };
}

// ---------- Exécution -------------------------------------------------------
const { dict, amb, corrupted } = buildDict();
console.log(`Dictionnaire: ${dict.size} entrées sûres, ${amb.length} ambigues exclues`);
console.log(`Fichiers detects corrompus (${corrupted.length}):\n  ${corrupted.join('\n  ')}`);

const srcFiles = [];
for (const d of SRC_DIRS) {
  const p = path.join(ROOT, d);
  if (fs.existsSync(p) && fs.statSync(p).isFile()) srcFiles.push(p);
  else walk(p, srcFiles);
}

// fichiers suivis modifiés -> phase 1
let modified = [];
try {
  modified = execSync('git diff --name-only', { cwd: ROOT, encoding: 'utf8' })
    .split('\n').map((s) => s.trim()).filter(Boolean);
} catch { /* ignore */ }

let total1 = 0, total2 = 0;
const log = [];
for (const file of srcFiles) {
  const rel = path.relative(ROOT, file).replace(/\\/g, '/');
  let text = fs.readFileSync(file, 'utf8');
  let changed = false;
  if (modified.includes(rel)) {
    const r = restoreHead(rel);
    if (r.restored > 0 && r.text) { text = r.text; total1 += r.restored; changed = true; log.push(`${rel}: ${r.restored} ligne(s) réalignée(s)`); }
  }
  const d = applyDict(text, dict);
  if (d.n > 0) {
    text = d.text; total2 += d.n; changed = true;
    log.push(`${rel}: ${d.n} mot(s) restauré(s) via dictionnaire`);
  }
  if (changed) fs.writeFileSync(file, text, 'utf8');
}
console.log(log.join('\n'));
console.log(`TOTAL: ${total1} ligne(s) réalignée(s), ${total2} mot(s) via dictionnaire`);

// ---------- Phase 3 : rapport ----------------------------------------------
console.log('\n--- Lignes encore suspectes (hors faux positifs) ---');
const BAD = /(Dconnexion|Paramtres|Rfrence|cration|prcis|Dtail|Cre le|vrifiez|tat |gnr |dcrit|Scurit|trsorerie|Mtier|publis\b|connect |souhaites|ventuelles|protges|conservs|thme|immdiatement|accder|tre connect|journaux|excut|rfrenc|utilisateurs? |ncessaire|erreurs? |vrification|informations\b)/;
const FALSE_POS = /(accessToken|notificationsApi|pending_validation|notification\.|\/parametres|parametres-compte|accesstoken)/;
const rep = [];
for (const file of srcFiles) {
  const rel = path.relative(ROOT, file).replace(/\\/g, '/');
  const txt = fs.readFileSync(file, 'utf8');
  if (NON_ASCII.test(txt) && false) continue;
  txt.split('\n').forEach((l, i) => {
    if (BAD.test(l) && !FALSE_POS.test(l)) rep.push(`${rel}:${i + 1}: ${l.trim().slice(0, 150)}`);
  });
}
console.log(rep.length ? rep.join('\n') : '(aucune)');
console.log(`\nClés ambigues exclues (${amb.length}): ${amb.slice(0, 80).join(', ')}`);
