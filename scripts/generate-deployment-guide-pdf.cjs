// Génère GUIDE_DEPLOIEMENT_ALL_BUSINESS.pdf à la racine du projet (10/11/2026).
// Guide complet et professionnel du déploiement en ligne de ALL BUSINESS.
const fs = require('fs');
const path = require('path');

let PDFKitPath;
try { PDFKitPath = path.resolve(__dirname, '..', 'backend', 'node_modules', 'pdfkit'); require.resolve(PDFKitPath); }
catch { PDFKitPath = require.resolve('pdfkit', { paths: [path.resolve(__dirname, '..')] }); }
const PDFDocument = require(PDFKitPath);

const OUT = path.resolve(__dirname, '..', 'GUIDE_DEPLOIEMENT_ALL_BUSINESS.pdf');

const NAVY = '#0F1C2E';
const BLUE = '#2563EB';
const BLUEL = '#DBEAFE';
const GREY = '#475569';
const LIGHT = '#F1F5F9';
const LINE = '#CBD5E1';
const WHITE = '#FFFFFF';
const GREEN = '#127A4F';

const PAGE_W = 595.28;
const PAGE_H = 841.89;
const M = 44;
const CONTENT_W = PAGE_W - M * 2;
const HEADER_H = 62;
const FOOTER_Y = PAGE_H - 30;
const BODY_TOP = HEADER_H + 14;
const BODY_BOTTOM = FOOTER_Y - 14;

const doc = new PDFDocument({ size: 'A4', margins: { top: 0, bottom: 0, left: 0, right: 0 }, autoPageBreak: false });
const stream = fs.createWriteStream(OUT);
doc.pipe(stream);

let currentPageTitle = '';
let pageNum = 0;

function newPage(title) {
  if (pageNum > 0) doc.addPage();
  pageNum += 1;
  currentPageTitle = title;
  doc.rect(0, 0, PAGE_W, HEADER_H).fill(NAVY);
  doc.rect(0, HEADER_H, PAGE_W, 3).fill(BLUE);
  doc.fontSize(9).fillColor('#93C5FD').font('Helvetica-Bold').text('ALL BUSINESS — Guide de déploiement', M, 16, { width: CONTENT_W });
  doc.fontSize(15).fillColor(WHITE).font('Helvetica-Bold').text(title, M, 28, { width: CONTENT_W });
  doc.fontSize(8).fillColor(GREY).font('Helvetica').text(`Guide de déploiement en ligne  ·  Page ${pageNum}`, M, FOOTER_Y, { width: CONTENT_W, align: 'center' });
  doc.moveTo(M, FOOTER_Y - 6).lineTo(PAGE_W - M, FOOTER_Y - 6).lineWidth(0.6).strokeColor(LINE).stroke();
  doc.y = BODY_TOP;
}

function ensureSpace(h) {
  if (doc.y + h > BODY_BOTTOM) {
    newPage(currentPageTitle + ' (suite)');
  }
}

function para(text, opts = {}) {
  const size = opts.size || 9.5;
  const color = opts.color || '#1E293B';
  const bold = opts.bold || false;
  const gap = opts.gap || 4;
  const width = opts.width || CONTENT_W;
  const x = opts.x || M;
  doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(size).fillColor(color);
  const h = doc.heightOfString(text, { width, lineGap: 2 });
  ensureSpace(h + gap);
  doc.text(text, x, doc.y, { width, lineGap: 2 });
  doc.y += gap;
}

function bullet(text, opts = {}) {
  const size = opts.size || 9.5;
  const x = opts.x || M;
  const width = (opts.width || CONTENT_W) - 14;
  doc.font('Helvetica').fontSize(size).fillColor('#1E293B');
  const h = doc.heightOfString(text, { width, lineGap: 2 });
  ensureSpace(h + 2);
  const y0 = doc.y;
  doc.fillColor(BLUE).font('Helvetica-Bold').text('•', x, y0, { width: 10 });
  doc.font('Helvetica').fillColor('#1E293B').text(text, x + 12, y0, { width, lineGap: 2 });
  doc.y = y0 + h + 2;
}

function sectionTitle(text) {
  ensureSpace(24);
  doc.font('Helvetica-Bold').fontSize(12.5).fillColor(NAVY).text(text, M, doc.y, { width: CONTENT_W });
  doc.y += 2;
  doc.rect(M, doc.y, CONTENT_W, 2).fill(BLUE);
  doc.y += 8;
}

function subTitle(text) {
  ensureSpace(16);
  doc.font('Helvetica-Bold').fontSize(10.5).fillColor(BLUE).text(text, M, doc.y, { width: CONTENT_W });
  doc.y += 4;
}

function table(headers, rows, widths, opts = {}) {
  const fontSize = opts.fontSize || 8;
  const headerFill = opts.headerFill || NAVY;
  const zebra = opts.zebra !== false;
  const pad = 3;
  const headerH = headers.reduce((m, h, i) => {
    const hh = doc.heightOfString(h, { width: widths[i] - pad * 2, lineGap: 1 });
    return Math.max(m, hh);
  }, 0) + pad * 2;
  ensureSpace(headerH + 2);
  const hy = doc.y;
  doc.rect(M, hy, CONTENT_W, headerH).fill(headerFill);
  let cx = M;
  headers.forEach((h, i) => {
    doc.font('Helvetica-Bold').fontSize(fontSize).fillColor(WHITE)
      .text(h, cx + pad, hy + pad, { width: widths[i] - pad * 2, lineGap: 1 });
    cx += widths[i];
  });
  doc.y = hy + headerH;
  rows.forEach((row, ri) => {
    const rowH = row.reduce((m, c, i) => {
      const hh = doc.heightOfString(String(c), { width: widths[i] - pad * 2, lineGap: 1 });
      return Math.max(m, hh);
    }, 0) + pad * 2;
    ensureSpace(rowH + 1);
    const ry = doc.y;
    if (zebra && ri % 2 === 1) doc.rect(M, ry, CONTENT_W, rowH).fill(LIGHT);
    cx = M;
    row.forEach((c, i) => {
      doc.font('Helvetica').fontSize(fontSize).fillColor('#1E293B')
        .text(String(c), cx + pad, ry + pad, { width: widths[i] - pad * 2, lineGap: 1 });
      cx += widths[i];
    });
    doc.y = ry + rowH;
  });
  doc.y += 4;
}

function codeBlock(text) {
  const lines = text.split('\n');
  const size = 7.5;
  const lineH = size + 2.5;
  const h = lines.length * lineH + 6;
  ensureSpace(h + 6);
  const y0 = doc.y;
  doc.rect(M, y0, CONTENT_W, h).fill('#F1F5F9');
  doc.rect(M, y0, 3, h).fill(BLUE);
  doc.font('Courier').fontSize(size).fillColor('#0F172A');
  lines.forEach((ln, i) => {
    doc.text(ln, M + 8, y0 + 4 + i * lineH, { width: CONTENT_W - 12, lineBreak: false });
  });
  doc.y = y0 + h + 6;
}

function kv(k, v) {
  const size = 9;
  doc.font('Helvetica-Bold').fontSize(size).fillColor(NAVY);
  const kh = doc.heightOfString(k, { width: 150, lineGap: 1 });
  doc.font('Helvetica').fontSize(size).fillColor('#1E293B');
  const vh = doc.heightOfString(v, { width: CONTENT_W - 154, lineGap: 1 });
  const h = Math.max(kh, vh) + 2;
  ensureSpace(h);
  const y0 = doc.y;
  doc.font('Helvetica-Bold').fontSize(size).fillColor(NAVY).text(k, M, y0, { width: 150, lineGap: 1 });
  doc.font('Helvetica').fontSize(size).fillColor('#1E293B').text(v, M + 154, y0, { width: CONTENT_W - 154, lineGap: 1 });
  doc.y = y0 + h;
}

function step(num, title, body) {
  ensureSpace(30);
  const y0 = doc.y;
  doc.rect(M, y0, 24, 24).fill(BLUE);
  doc.font('Helvetica-Bold').fontSize(11).fillColor(WHITE).text(String(num), M, y0 + 5, { width: 24, align: 'center' });
  doc.font('Helvetica-Bold').fontSize(10.5).fillColor(NAVY).text(title, M + 32, y0 + 2, { width: CONTENT_W - 32 });
  doc.y = y0 + 26;
  if (body) para(body, { size: 9, gap: 6 });
}

// ---------------- COUVERTURE ----------------
pageNum = 0;
doc.rect(0, 0, PAGE_W, PAGE_H).fill(NAVY);
doc.save();
doc.fillOpacity(0.08).fillColor(WHITE).circle(PAGE_W - 80, 120, 180).fill();
doc.fillOpacity(0.05).circle(120, PAGE_H - 100, 140).fill();
doc.restore();
doc.rect(0, 0, 8, PAGE_H).fill(BLUE);

doc.font('Helvetica-Bold').fontSize(11).fillColor('#93C5FD').text('ALL BUSINESS', M + 16, 60, { width: CONTENT_W });
doc.font('Helvetica').fontSize(10).fillColor('#CBD5E1').text('Plateforme de mise en relation économique — Congo-Brazzaville', M + 16, 76, { width: CONTENT_W });

doc.font('Helvetica-Bold').fontSize(30).fillColor(WHITE).text('Guide de déploiement', M + 16, 150, { width: CONTENT_W, lineGap: 2 });
doc.font('Helvetica-Bold').fontSize(30).fillColor('#93C5FD').text('en ligne', M + 16, doc.y + 2, { width: CONTENT_W, lineGap: 2 });

doc.moveTo(M + 16, doc.y + 10).lineTo(M + 16 + 120, doc.y + 10).lineWidth(3).strokeColor(BLUE).stroke();
doc.y += 24;

doc.font('Helvetica').fontSize(11).fillColor('#E2E8F0').text(
  'Déploiement pas à pas de ALL BUSINESS : base de données sur Supabase, frontend et backend sur Render puis sur Vercel, liaison des services, nom de domaine et paramètres. À la fin : réalisation de mon portfolio via Vercel (informations, projets, services, contacts).',
  M + 16, doc.y, { width: CONTENT_W - 16, lineGap: 3 }
);
doc.y += 20;

const stats = [
  ['2', 'plateformes (Render, Vercel)'],
  ['1', 'base Supabase'],
  ['4', 'services à lier'],
  ['∞', 'étapes détaillées'],
];
const tileW = (CONTENT_W - 16) / 2;
const tileH = 58;
let sx = M + 16;
let sy = doc.y;
stats.forEach((s, i) => {
  const col = i % 2;
  const row = Math.floor(i / 2);
  const x = sx + col * (tileW + 8);
  const y = sy + row * (tileH + 8);
  doc.rect(x, y, tileW, tileH).fill('#1E3A5F');
  doc.rect(x, y, 4, tileH).fill(BLUE);
  doc.font('Helvetica-Bold').fontSize(24).fillColor(WHITE).text(s[0], x + 14, y + 8, { width: tileW - 20 });
  doc.font('Helvetica').fontSize(9).fillColor('#93C5FD').text(s[1], x + 14, y + 38, { width: tileW - 20 });
});
doc.y = sy + 2 * (tileH + 8) + 10;

doc.font('Helvetica').fontSize(9).fillColor('#94A3B8').text('Sommaire', M + 16, doc.y, { width: CONTENT_W });
doc.y += 4;
const toc = [
  '1. Prérequis et préparation du dépôt',
  '2. Déploiement de la base de données sur Supabase',
  '3. Déploiement sur Render (backend puis frontend)',
  '4. Déploiement sur Vercel (frontend puis backend)',
  '5. Configuration et liaison entre les services',
  '6. Nom de domaine et paramètres nécessaires',
  '7. Vérifications après déploiement',
  '8. Réaliser mon portfolio via Vercel',
  'Annexe — Variables d’environnement et dépannage',
];
toc.forEach((t) => {
  doc.font('Helvetica').fontSize(9.5).fillColor('#CBD5E1').text(t, M + 16, doc.y, { width: CONTENT_W });
  doc.y += 13;
});

doc.font('Helvetica').fontSize(8.5).fillColor('#64748B').text('Document généré automatiquement le 10 novembre 2026 — ALL BUSINESS.', M + 16, PAGE_H - 40, { width: CONTENT_W });
doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#93C5FD').text('Page 1', M + 16, PAGE_H - 26, { width: CONTENT_W, align: 'center' });

// ---------------- 1. PREREQUIS ----------------
newPage('1. Prérequis et préparation du dépôt');

sectionTitle('1.1 Ce qu’il faut avoir avant de commencer');
bullet('Un compte GitHub avec le dépôt ALL BUSINESS poussé (branche master).', { size: 9 });
bullet('Un compte Supabase (supabase.com) pour la base de données.', { size: 9 });
bullet('Un compte Render (render.com) pour le backend et/ou le frontend.', { size: 9 });
bullet('Un compte Vercel (vercel.com) pour le frontend et/ou le backend.', { size: 9 });
bullet('Node.js ≥ 18 et npm installés localement pour tester avant déploiement.', { size: 9 });
bullet('Les secrets de production : JWT_SECRET long et aléatoire, mots de passe base, clés API.', { size: 9 });

sectionTitle('1.2 Préparer le dépôt');
step(1, 'Vérifier le build local', 'Lancer npm run typecheck puis npm run build. Tout doit être vert avant tout déploiement.');
step(2, 'Créer backend/.env de production', 'Ne jamais committer le fichier .env. Renseigner les variables listées en annexe (DB_*, JWT_*, SMTP_*, GOOGLE_*, SENT_DM_*, CORS_ORIGIN).');
step(3, 'Vérifier .gitignore', 'S’assurer que backend/.env, node_modules/, dist/, storage/ et les fichiers *.tmp.* sont ignorés.');
step(4, 'Pousser sur GitHub', 'git add . && git commit -m "Préparation déploiement" && git push origin master.');
step(5, 'Noter les adresses souhaitées', 'Render : all-business.onrender.com — Vercel : allbusiness.vercel.app.');

sectionTitle('1.3 Architecture cible recommandée');
para('Pour ALL BUSINESS, la configuration la plus simple et robuste est la suivante : la base de données sur Supabase, l’API backend sur Render (all-business.onrender.com) et l’interface frontend sur Vercel (allbusiness.vercel.app). Le frontend appelle l’API via la variable VITE_API_URL. Cette répartition est celle détaillée ci-dessous ; les sections Render et Vercel montrent aussi comment tout héberger sur une seule plateforme si vous le préférez.', { size: 9 });

// ---------------- 2. SUPABASE ----------------
newPage('2. Déploiement de la base de données sur Supabase');

sectionTitle('2.1 Créer le projet Supabase');
step(1, 'Créer un compte', 'Aller sur https://supabase.com, se connecter avec GitHub ou e-mail.');
step(2, 'Nouveau projet', 'Cliquer « New project », choisir une organisation, nommer le projet « all-business », choisir une région proche (ex. Frankfurt pour l’Afrique centrale si disponible), définir un mot de passe fort pour la base.');
step(3, 'Récupérer les identifiants', 'Dans Project Settings → Database, noter : Host (db.xxxxx.supabase.co), Port 5432 (ou 6543 pour le pooler), Database name « postgres », User « postgres », Password (celui défini).');
step(4, 'Récupérer l’URL de connexion', 'Copier la « Connection string » (mode URI) : postgresql://postgres:<PASSWORD>@db.xxxxx.supabase.co:5432/postgres.');

sectionTitle('2.2 Adapter ALL BUSINESS à Supabase (PostgreSQL)');
para('ALL BUSINESS est conçu pour MySQL 8. Supabase fournit PostgreSQL. Deux options :', { size: 9 });
bullet('Option A — Adapter le backend au pilote pg (recommandé si vous restez sur Supabase) : installer pg, remplacer mysql2 par pg dans backend/src/config/database.ts et adapter les requêtes SQL spécifiques (GROUP_CONCAT, LIMIT ?, NOW(), etc.).', { size: 9 });
bullet('Option B — Utiliser un hébergeur MySQL managé (Railway, PlanetScale, Aiven) si vous ne voulez pas adapter le code : garder mysql2 et simplement pointer DB_HOST/DB_PORT/DB_USER/DB_PASSWORD/DB_NAME vers ce service.', { size: 9 });
para('Les étapes ci-dessous supposent l’Option A (Supabase). Si vous choisissez l’Option B, sautez à la section 2.4.', { size: 9, color: GREY });

sectionTitle('2.3 Appliquer le schéma sur Supabase');
step(1, 'Installer le client psql', 'Installer PostgreSQL client (psql) localement, ou utiliser l’éditeur SQL de Supabase.');
step(2, 'Exécuter les migrations dans l’ordre', 'Les fichiers sont dans database/migrations/ (001 → 038). Les exécuter alphabétiquement. Avec psql : psql "<CONNECTION_STRING>" -f database/migrations/001_*.sql puis répéter pour chaque fichier. Ou utiliser le SQL Editor de Supabase en collant le contenu de chaque migration.');
step(3, 'Charger les seeds', 'Exécuter les fichiers database/seeds/*.sql dans l’ordre (roles, permissions, role-permissions, catalog, settings, puis les données de démonstration si besoin).');
step(4, 'Vérifier', 'Dans Supabase → Table Editor, contrôler la présence des 58 tables (users, roles, permissions, service_requests, missions, payments, receipts, etc.).');

sectionTitle('2.4 Variables de connexion à noter');
table(
  ['Variable backend', 'Valeur (Supabase)', 'Remarque'],
  [
    ['DB_HOST', 'db.xxxxx.supabase.co', 'Hôte fourni par Supabase'],
    ['DB_PORT', '5432 (ou 6543 pooler)', '6543 recommandé en production'],
    ['DB_USER', 'postgres', 'Utilisateur par défaut'],
    ['DB_PASSWORD', '<mot de passe choisi>', 'Jamais dans le dépôt'],
    ['DB_NAME', 'postgres', 'Base par défaut Supabase'],
    ['DB_SSL', 'true', 'Supabase exige SSL'],
  ],
  [110, 200, 189],
  { fontSize: 8 }
);

// ---------------- 3. RENDER ----------------
newPage('3. Déploiement sur Render (on commence par Render)');

sectionTitle('3.1 Créer le service backend (API) sur Render');
step(1, 'Nouveau Web Service', 'Sur https://dashboard.render.com, cliquer « New + » → « Web Service », connecter le dépôt GitHub ALL BUSINESS.');
step(2, 'Paramètres du service', 'Name : all-business-api (ou all-business). Region : la plus proche. Branch : master. Root Directory : (laisser vide, racine). Runtime : Node.');
step(3, 'Build Command', 'npm install && npm run build --workspace backend (ou cd backend && npm install && npm run build).');
step(4, 'Start Command', 'cd backend && node dist/server.js (adapter selon backend/package.json scripts).');
step(5, 'Instance Type', 'Free pour tester, Starter (7 $/mois) pour la production (pas de mise en veille).');
step(6, 'Variables d’environnement', 'Dans l’onglet Environment, ajouter toutes les variables listées en annexe (DB_*, JWT_*, CORS_ORIGIN, SMTP_*, GOOGLE_*, SENT_DM_*, STORAGE_DIR).');
step(7, 'Adresse', 'Render attribue une URL du type https://all-business.onrender.com. Vous pouvez la personnaliser dans Settings → Custom Domains si le nom est disponible.');
step(8, 'Déployer', 'Cliquer « Create Web Service ». Render construit et démarre l’API. Vérifier https://all-business.onrender.com/api/v1/health.');

sectionTitle('3.2 Créer le service frontend sur Render (optionnel)');
para('Si vous voulez tout héberger sur Render, créez un second service de type « Static Site » pour le frontend.', { size: 9 });
step(1, 'Nouveau Static Site', '« New + » → « Static Site », même dépôt GitHub.');
step(2, 'Build Command', 'npm install && npm run build --workspace frontend.');
step(3, 'Publish Directory', 'frontend/dist.');
step(4, 'Variables d’environnement', 'Ajouter VITE_API_URL = https://all-business.onrender.com/api/v1 (l’URL de l’API backend déployée).');
step(5, 'Réécriture SPA', 'Dans Settings → Redirects/Rewrites, ajouter une règle « /* → /index.html » (status 200) pour que React Router fonctionne.');
step(6, 'Adresse', 'Render attribue https://all-business-frontend.onrender.com. Vous pouvez viser all-business.onrender.com pour le frontend si vous n’hébergez pas l’API sur Render.');

sectionTitle('3.3 Liaison backend ↔ frontend sur Render');
bullet('Dans le backend Render, mettre CORS_ORIGIN = URL exacte du frontend (ex. https://all-business.onrender.com ou https://allbusiness.vercel.app).', { size: 9 });
bullet('Dans le frontend, mettre VITE_API_URL = URL exacte de l’API backend (ex. https://all-business.onrender.com/api/v1).', { size: 9 });
bullet('Redéployer les deux services après modification des variables (Manual Deploy → Deploy latest commit).', { size: 9 });

// ---------------- 4. VERCEL ----------------
newPage('4. Déploiement sur Vercel');

sectionTitle('4.1 Déployer le frontend sur Vercel');
step(1, 'Importer le projet', 'Sur https://vercel.com, cliquer « Add New… » → « Project », importer le dépôt GitHub ALL BUSINESS.');
step(2, 'Framework', 'Vercel détecte Vite. Root Directory : frontend. Build Command : npm run build. Output Directory : dist.');
step(3, 'Variables d’environnement', 'Ajouter VITE_API_URL = https://all-business.onrender.com/api/v1 (URL de l’API).');
step(4, 'Déployer', 'Cliquer « Deploy ». Vercel construit et publie sur https://allbusiness.vercel.app (ou un nom généré).');
step(5, 'Réécriture SPA', 'Vercel gère automatiquement les SPA Vite ; vérifier que vercel.json contient bien "rewrites": [{"source":"/(.*)","destination":"/index.html"}] si besoin.');
step(6, 'Personnaliser le nom', 'Dans Project Settings → Domains, ajouter allbusiness.vercel.app (ou un domaine personnalisé) et le définir comme domaine principal.');

sectionTitle('4.2 Déployer le backend sur Vercel (optionnel)');
para('Vercel peut héberger l’API Express sous forme de serverless functions. C’est possible mais moins adapté à une API longue (webhooks, connexions MySQL persistantes). Préférer Render pour le backend. Si vous choisissez Vercel pour tout :', { size: 9 });
step(1, 'Adapter le backend', 'Créer un fichier api/index.ts qui exporte l’app Express (module.exports = app) et configurer vercel.json avec "builds": [{"src":"backend/src/server.ts","use":"@vercel/node"}].');
step(2, 'Variables d’environnement', 'Ajouter dans Vercel les mêmes variables que pour Render (DB_*, JWT_*, CORS_ORIGIN, etc.).');
step(3, 'Adresse', 'L’API sera disponible sur https://allbusiness.vercel.app/api/v1/... (ou un sous-domaine api.allbusiness.vercel.app).');
step(4, 'Mise en veille', 'Les fonctions serverless se réveillent à la demande ; prévoir un ping régulier ou utiliser Render pour éviter la latence au premier appel.');

sectionTitle('4.3 Liaison frontend ↔ backend sur Vercel');
bullet('Frontend Vercel : VITE_API_URL = URL de l’API (Render ou Vercel).', { size: 9 });
bullet('Backend : CORS_ORIGIN = https://allbusiness.vercel.app (et l’URL Render si vous gardez les deux).', { size: 9 });
bullet('Après toute modification de variable, redéployer (Deployments → Redeploy).', { size: 9 });

// ---------------- 5. CONFIGURATION ----------------
newPage('5. Configuration et liaison entre les services');

sectionTitle('5.1 Variables d’environnement essentielles');
table(
  ['Groupe', 'Variables', 'Valeur type'],
  [
    ['Serveur', 'PORT, NODE_ENV, CORS_ORIGIN', '4000, production, URL frontend'],
    ['Base', 'DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME', 'Identifiants Supabase/MySQL'],
    ['Sécurité', 'JWT_SECRET, JWT_EXPIRES_IN', 'Chaîne longue aléatoire, 8h'],
    ['Métier', 'DEFAULT_COMMISSION_RATE_PCT, DEFAULT_DUAL_VALIDATION_THRESHOLD', '5, 500000'],
    ['E-mails', 'MAIL_CHANNEL, SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS', 'smtp, smtp.gmail.com, 587, ...'],
    ['Google', 'GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET', 'Console Google Cloud'],
    ['SentDM', 'SENT_DM_API_KEY, SENT_DM_WEBHOOK_SECRET, SENT_DM_TEMPLATE_NAME', 'Tableau de bord SentDM'],
    ['Stockage', 'STORAGE_DIR', './storage (ou volume persistant)'],
    ['Rate limit', 'RATE_LIMIT_WINDOW_MS, RATE_LIMIT_MAX', '60000, 300'],
  ],
  [90, 260, 149],
  { fontSize: 8 }
);

sectionTitle('5.2 Lier le frontend à l’API');
para('Le frontend lit la variable VITE_API_URL au moment du build. Deux cas :', { size: 9 });
bullet('Développement local : Vite proxy /api → 127.0.0.1:4000 (pas de variable nécessaire).', { size: 9 });
bullet('Production : définir VITE_API_URL=https://all-business.onrender.com/api/v1 (ou l’URL Vercel de l’API) dans Render/Vercel, puis rebuilder.', { size: 9 });

sectionTitle('5.3 Lier le backend à la base');
para('Renseigner DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME avec les valeurs Supabase (ou MySQL managé). Si Supabase, activer SSL (DB_SSL=true) et utiliser le port pooler 6543 en production pour éviter les limites de connexions.', { size: 9 });

sectionTitle('5.4 Lier les services externes');
bullet('SMTP (e-mails) : créer un mot de passe d’application Gmail (ou un compte SendGrid/Mailgun), renseigner SMTP_* et passer MAIL_CHANNEL=smtp.', { size: 9 });
bullet('Google (connexion) : console Google Cloud → APIs & Services → Credentials → OAuth client ID (Web). Origines autorisées : https://allbusiness.vercel.app et http://localhost:5170. Renseigner GOOGLE_CLIENT_ID/SECRET.', { size: 9 });
bullet('SentDM (SMS/WhatsApp/RCS) : créer un compte sur https://app.sent.dm, récupérer la clé API, créer un modèle approuvé, renseigner SENT_DM_* et le webhook https://<domaine>/api/v1/messaging/webhooks.', { size: 9 });
bullet('Stockage privé : monter un volume persistant sur Render (ou utiliser Supabase Storage) pour STORAGE_DIR, sinon les fichiers (KYC, avatars) disparaissent au redéploiement.', { size: 9 });

// ---------------- 6. DOMAINE ----------------
newPage('6. Nom de domaine et paramètres nécessaires');

sectionTitle('6.1 Utiliser les sous-domaines gratuits');
bullet('Render : all-business.onrender.com (à réserver dans Settings → Custom Domains si disponible).', { size: 9 });
bullet('Vercel : allbusiness.vercel.app (à définir comme domaine principal du projet).', { size: 9 });

sectionTitle('6.2 Brancher un domaine personnalisé (optionnel)');
step(1, 'Acheter un domaine', 'Ex. allbusiness.cg ou all-business.com chez un registrar.');
step(2, 'Vercel', 'Project Settings → Domains → Add → saisir le domaine. Vercel fournit les enregistrements DNS (A et CNAME) à créer chez le registrar.');
step(3, 'Render', 'Settings → Custom Domains → Add Custom Domain → suivre les instructions DNS (CNAME vers onrender.com).');
step(4, 'SSL', 'Vercel et Render provisionnent automatiquement un certificat HTTPS (Let’s Encrypt). Attendre la validation DNS (quelques minutes à 48 h).');
step(5, 'Mettre à jour CORS_ORIGIN', 'Ajouter le nouveau domaine à CORS_ORIGIN (séparé par virgule si plusieurs) et redéployer le backend.');

sectionTitle('6.3 Paramètres à renseigner dans l’application');
para('Dans le tableau de bord admin ALL BUSINESS (route /parametres), vérifier :', { size: 9 });
bullet('Nom de la société, coordonnées, logo.', { size: 9 });
bullet('Taux de commission (5 %), seuil de double validation (500 000 FCFA), acompte (30 %), délai de confirmation (72 h).', { size: 9 });
bullet('Comptes financiers (CASH, BANK, MTN, AIRTEL) et plan comptable.', { size: 9 });
bullet('Canaux OTP/e-mail/SMS (log en dev, smtp/sentdm en prod).', { size: 9 });

// ---------------- 7. VERIFICATIONS ----------------
newPage('7. Vérifications après déploiement');

sectionTitle('7.1 Checklist de mise en production');
bullet('GET /api/v1/health renvoie { database: "up" }.', { size: 9 });
bullet('La page d’accueil s’affiche sur https://allbusiness.vercel.app.', { size: 9 });
bullet('Inscription d’un compte client puis connexion réussies.', { size: 9 });
bullet('Création d’une demande et affectation par un agent.', { size: 9 });
bullet('Validation KYC et mission complète (acompte → exécution → confirmation → reçu).', { size: 9 });
bullet('Envoi d’un e-mail (mot de passe oublié) réellement reçu.', { size: 9 });
bullet('Webhook SentDM configuré et testé (si SMS activé).', { size: 9 });
bullet('Sauvegarde MySQL/Postgres planifiée (npm run backup ou dump Supabase).', { size: 9 });

sectionTitle('7.2 Dépannage rapide');
table(
  ['Symptôme', 'Cause probable', 'Correction'],
  [
    ['API inaccessible / 502', 'Service en veille (Render free) ou crash', 'Passer en plan Starter ou vérifier les logs Render'],
    ['database: down', 'Mauvais DB_* ou SSL manquant', 'Vérifier les variables et DB_SSL=true pour Supabase'],
    ['CORS error dans le navigateur', 'CORS_ORIGIN ne correspond pas', 'Mettre l’URL exacte du frontend (avec https://)'],
    ['Images/files perdus au redéploiement', 'STORAGE_DIR éphémère', 'Monter un volume persistant ou utiliser Supabase Storage'],
    ['Google button absent', 'GOOGLE_CLIENT_ID vide', 'Renseigner la console Google Cloud'],
    ['E-mails non reçus', 'MAIL_CHANNEL=log', 'Passer MAIL_CHANNEL=smtp + SMTP_*'],
  ],
  [150, 170, 179],
  { fontSize: 8 }
);

// ---------------- 8. PORTFOLIO ----------------
newPage('8. Réaliser mon portfolio via Vercel');

sectionTitle('8.1 Objectif');
para('Créer un site portfolio personnel hébergé sur Vercel, présentant mes informations, les projets réalisés, les services proposés et les moyens de contact. Ce portfolio est distinct de ALL BUSINESS mais utilise la même plateforme Vercel.', { size: 9 });

sectionTitle('8.2 Créer le projet portfolio');
step(1, 'Créer un dépôt GitHub', 'Créer un nouveau dépôt « portfolio » (ou « marc-portfolio ») avec un projet React/Vite ou HTML statique.');
step(2, 'Importer sur Vercel', 'Vercel → Add New → Project → importer le dépôt portfolio.');
step(3, 'Configurer', 'Framework : Vite (ou Other si HTML pur). Build Command : npm run build. Output Directory : dist (ou root pour HTML pur).');
step(4, 'Déployer', 'Cliquer Deploy. Le site sera disponible sur https://portfolio-xxxx.vercel.app.');
step(5, 'Nom de domaine', 'Dans Domains, ajouter un domaine personnalisé ou utiliser le sous-domaine Vercel. Objectif : une URL propre du type https://marc-portfolio.vercel.app.');

sectionTitle('8.3 Contenu à mettre dans le portfolio');
subTitle('Informations personnelles');
bullet('Nom complet : Marc Daice (à adapter).', { size: 9 });
bullet('Titre professionnel : Développeur full-stack / Ingénieur logiciel.', { size: 9 });
bullet('Courte présentation (bio) : qui je suis, ce que je fais, ma valeur ajoutée.', { size: 9 });
bullet('Photo de profil professionnelle.', { size: 9 });
bullet('Localisation : Congo-Brazzaville.', { size: 9 });

subTitle('Projets déjà réalisés');
bullet('ALL BUSINESS — plateforme de mise en relation économique (React, Express, MySQL, 58 tables, 52 tests). Lien : https://allbusiness.vercel.app', { size: 9 });
bullet('Autres projets personnels ou professionnels (nom, description, stack, lien démo, lien code).', { size: 9 });
bullet('Captures d’écran ou vidéos de démonstration pour chaque projet.', { size: 9 });

subTitle('Services proposés');
bullet('Développement web (frontend React/Vite, backend Node/Express).', { size: 9 });
bullet('Conception et modélisation de bases de données (MySQL/PostgreSQL).', { size: 9 });
bullet('Intégration d’API et de services tiers (paiement, e-mail, SMS).', { size: 9 });
bullet('Déploiement et mise en production (Render, Vercel, Supabase).', { size: 9 });
bullet('Maintenance et évolutions d’applications existantes.', { size: 9 });

subTitle('Moyens de contact');
bullet('WhatsApp : 064007248 (lien https://wa.me/242064007248).', { size: 9 });
bullet('E-mail : marcdaice20@gmail.com (lien mailto:marcdaice20@gmail.com).', { size: 9 });
bullet('Formulaire de contact sur le site (envoi via e-mail ou service comme Formspree).', { size: 9 });
bullet('Liens GitHub / LinkedIn si disponibles.', { size: 9 });

sectionTitle('8.4 Conseils pour un portfolio professionnel');
bullet('Design sobre et lisible, responsive mobile, mode clair/sombre.', { size: 9 });
bullet('Temps de chargement rapide (images optimisées, pas de polices distantes inutiles).', { size: 9 });
bullet('Chaque projet : titre, description, stack, démo, code, ce que j’ai appris.', { size: 9 });
bullet('Mettre en avant les résultats concrets (nombre de tests, modules, tables, déploiement).', { size: 9 });
bullet('Garder les coordonnées visibles en haut et en bas de page.', { size: 9 });

// ---------------- ANNEXE ----------------
newPage('Annexe — Variables d’environnement et dépannage');

sectionTitle('A.1 Variables complètes (backend/.env)');
codeBlock(
  'PORT=4000\nNODE_ENV=production\nDB_HOST=db.xxxxx.supabase.co\nDB_PORT=6543\nDB_USER=postgres\nDB_PASSWORD=<secret>\nDB_NAME=postgres\nJWT_SECRET=<chaine-longue-aleatoire>\nJWT_EXPIRES_IN=8h\nDEFAULT_COMMISSION_RATE_PCT=5\nDEFAULT_DUAL_VALIDATION_THRESHOLD=500000\nMAIL_CHANNEL=smtp\nSMTP_HOST=smtp.gmail.com\nSMTP_PORT=587\nSMTP_SECURE=false\nSMTP_USER=<email>\nSMTP_PASS=<mot-de-passe-app>\nGOOGLE_CLIENT_ID=<id>\nGOOGLE_CLIENT_SECRET=<secret>\nSENT_DM_API_KEY=<cle>\nSENT_DM_WEBHOOK_SECRET=<secret>\nSENT_DM_TEMPLATE_NAME=<modele>\nSTORAGE_DIR=./storage\nCORS_ORIGIN=https://allbusiness.vercel.app\nRATE_LIMIT_WINDOW_MS=60000\nRATE_LIMIT_MAX=300'
);

sectionTitle('A.2 Variables frontend (Vercel/Render)');
codeBlock('VITE_API_URL=https://all-business.onrender.com/api/v1');

sectionTitle('A.3 Commandes utiles');
codeBlock(
  'npm install\nnpm run migrate && npm run seed\nnpm run dev\nnpm run typecheck\nnpm test\nnpm run build\nnpm run backup'
);

para('FIN — Guide de déploiement ALL BUSINESS. Toute mise à jour fonctionnelle doit mettre à jour ce document.', { size: 9, bold: true, color: NAVY });

doc.end();
stream.on('error', (e) => { console.error('ERREUR ÉCRITURE:', e); });
stream.on('finish', () => { console.log('PDF écrit :', OUT, fs.statSync(OUT).size, 'octets'); });