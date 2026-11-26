// Génère le PDF de déploiement ALL BUSINESS à la racine du projet (03/11/2026).
// pdfkit est déjà présent (workspace backend) ; aucune dépendance nouvelle.
const fs = require('fs');
const path = require('path');
let PDFKitPath;
try { PDFKitPath = path.resolve(__dirname, '..', 'backend', 'node_modules', 'pdfkit'); require.resolve(PDFKitPath); }
catch { PDFKitPath = require.resolve('pdfkit', { paths: [path.resolve(__dirname, '..')] }); }
const PDFDocument = require(PDFKitPath);

const OUT = path.resolve(__dirname, '..', 'DEPLOIEMENT_ALL_BUSINESS.pdf');

const doc = new PDFDocument({ size: 'A4', margins: { top: 56, bottom: 56, left: 56, right: 56 } });
const stream = fs.createWriteStream(OUT);
doc.pipe(stream);

const NAVY = '#13253d', GREEN = '#127a4f', GREY = '#4a5565', LINE = '#c7d0da';
const W = doc.page.width - 112;

let y = 0;
const H1 = (t) => {
  doc.moveDown(0.6);
  doc.fontSize(16).fillColor(NAVY).font('Helvetica-Bold').text(t, 56, doc.y, { width: W, lineGap: 2 });
  doc.moveDown(0.25);
  doc.rect(56, doc.y, W, 2).fill(GREEN);
  doc.moveDown(0.7);
};
const H2 = (t) => {
  doc.moveDown(0.4);
  doc.fontSize(12.5).fillColor(GREEN).font('Helvetica-Bold').text(t, 56, doc.y, { width: W, lineGap: 1 });
  doc.moveDown(0.35);
};
const P = (t) => {
  doc.fontSize(10).fillColor('#1c2732').font('Helvetica')
    .text(t, 56, doc.y, { width: W, lineGap: 2.4 });
};
const BULLET = (t) => {
  doc.fontSize(10).fillColor('#1c2732').font('Helvetica')
    .text('•  ' + t, 56, doc.y, { width: W, lineGap: 2.4, indent: 10 });
};
const CODE = (t) => {
  doc.moveDown(0.25);
  const h = doc.heightOfString(t, { width: W - 16, font: 'Courier', lineGap: 1.5 }) + 12;
  doc.rect(56, doc.y, W, h).fill('#f3f6f9');
  doc.fontSize(9).fillColor('#0b3b28').font('Courier').text(' ' + t.split('\n').join('\n '), 60, doc.y + 6, { width: W - 16, lineGap: 1.5 });
  doc.moveDown(0.6);
};
const KV = (k, v) => {
  doc.fontSize(10).font('Helvetica-Bold').fillColor(NAVY).text(k + ' :', 56, doc.y, { width: 150, continued: false });
  doc.font('Helvetica').fillColor('#1c2732').text(v, 210, doc.y, { width: W - 154, lineGap: 2.2 });
};

doc.y = 70;
doc.fontSize(22).fillColor(NAVY).font('Helvetica-Bold')
  .text('ALL BUSINESS — Guide de déploiement', 56, 70, { width: W });
doc.moveDown(0.2);
doc.fontSize(10.5).fillColor(GREY).font('Helvetica')
  .text('Du projet local (React + Express + MySQL) vers l’hôte : hébergement de l’API et de l’interface, base de données, variables d’environnement, paiements Mobile Money et reçus, sécurité et checklist de mise en production. Document généré automatiquement le 03/11/2026.', 56, doc.y, { width: W, lineGap: 2.5 });

H1('1. Vue d’ensemble : où mettre quoi');

P('L’application se compose de trois éléments distincts. Ils n’ont PAS les mêmes exigences d’hébergement :');
BULLET('Backend (API Express Node.js, dossier backend/) : service 24/7 avec process permanent — hébergeable sur Render (Web Service), Railway, Fly.io…');
BULLET('Frontend (interface React + Vite, dossier frontend/) : site statique après `npm run build` — Vercel, Netlify ou le même Render (site statique).');
BULLET('Base de données MySQL : service MANAGÉ externe — Clever Cloud, Aiven, Railway MySQL, ou ScaleGrid. Render ne propose plus de MySQL géré : passer par un de ces fournisseurs (ou PostgreSQL si l’on accepte d’adapter le driver, non recommandé ici).');

H2('Recommandation la plus simple (2 fournisseurs)');
P('• Base MySQL : Clever Cloud « plan craft xs » (ou Aiven free) — reste toujours allumée.\n• API + interface : Render — 1 Web Service (backend) + 1 Static Site (frontend/dist).');

H2('Variante tout-en-un');
P('Railway accepte MySQL + Node + statique dans le même projet (attention au budget à l heure ; le plan gratuit dev est un crédit limité).');

H1('2. Prérequis avant tout déploiement');
BULLET('Le dépôt Git contient tout le projet (migrations, seeds, code) — le déploiement se fait depuis GitHub/GitLab.');
BULLET('Node.js 20+ ; le projet utilise des workspaces npm (npm install à la racine installe backend, frontend, shared).');
BULLET('Prendre note des secrets à définir : voir §4 (DB, JWT, SMTP, OTP, webhooks MTN/Airtel).');
CODE(`# Vérifier en local avant de pousser :
npm install
npm run migrate && npm run seed     # base locale : all_business
npm run test                        # doit afficher : 52 passed
npm run build                       # frontend/dist produit`)

H1('3. Étape A — Créer la base MySQL managée');
P('Sur Clever Cloud (exemple le plus direct) : créer un add-on MySQL, noter l’hôte, l’utilisateur, le mot de passe et le nom de la base. Exécuter les migrations UNE fois avec un terminal local pointant vers cette base :');
CODE(`# Variable d’environnement temporaire (bash) :
DB_HOST=<host clever cloud> DB_PORT=3306 DB_NAME=<base> DB_USER=<user> DB_PASSWORD=<mdp> \
npx tsx scripts/migrate.ts

# IMPORTANT : le seed de démonstration NE DOIT PAS être appliqué en production.
# Les migrations créent le schéma ; les compte de démo restent en développement.`)
BULLET('Si la plateforme propose unSQL runner, ouvrir mysql et exécuter les fichiers de database/migrations/ dans l’ordre (001 → 030). Le script scripts/migrate.ts applique le même contenu et journalise dans schema_migrations.');
BULLET('Règle de sécurité : ne jamais exécuter `npm run seed` contre la base de production (comptes de démo + mot de passe commun `allbusiness`).');
BULLET('Sauvegardes : activer les dumps quotidiens du fournisseur, ou planifier `npm run backup` (scripts/backup.ts) sur une machine de confiance.');

H1('4. Étape B — Déployer l’API sur Render (Web Service)');
P('1) Pousser le dépôt sur GitHub. 2) Sur render.com : New → Web Service, connecter le dépôt. 3) Renseigner :');
CODE(`Branche            : master
Root Directory     : (racine du dépôt)
Runtime/Environment: Node
Build Command      : npm install
Start Command      : npm run dev:backend   ← uniquement en local !
                     En production : npx tsx backend/src/server.ts
                     (NODE_ENV=production, écoute sur le PORT fourni par l’hôte)`)
P('Variables d’environnement du service (onglet Environment) :');
CODE(`NODE_ENV=production
PORT=4000                       # Render injecte son propre PORT en découvrant process.env.PORT
DB_HOST=<hôte mysql managé>
DB_PORT=3306
DB_NAME=<nom de base>
DB_USER=<utilisateur>
DB_PASSWORD=<mot de passe>

JWT_ACCESS_SECRET=<chaîne aléatoire 64+>
JWT_REFRESH_SECRET=<autre chaîne aléatoire 64+>
ACCESS_TTL_MIN=15
REFRESH_TTL_DAYS=30

OTP_CHANNEL=log                 # e-mail via SMTP :
SMTP_HOST=smtp.sendgrid.net (ou votre fournisseur)
SMTP_PORT=587
SMTP_USER=apikey
SMTP_PASSWORD=<clé>
MAIL_FROM="ALL BUSINESS <no-reply@votre-domaine.com>"

MAIL_CHANNEL=smtp
SMS_CHANNEL=log                 # SentDM :
SENT_DM_API_KEY=<clé SentDM>
SENT_DM_TEMPLATE_NAME=<modèle>
SENT_DM_WEBHOOK_SECRET=<chaîne aléatoire>
CONTACT_EMAIL=support@votre-domaine.com

MTN_WEBHOOK_SECRET=<chaîne aléatoire>
AIRTEL_WEBHOOK_SECRET=<autre chaîne aléatoire>

GOOGLE_CLIENT_ID=              # laisser vide : connexion Google désactivée (consigne)`)
P('Authentification des webhooks Mobile Money : les routes /webhooks vérifient une signature HMAC (X-Webhook-Signature) calculée sur id.timestamp.corps — MTN_WEBHOOK_SECRET et AIRTEL_WEBHOOK_SECRET sont OBLIGATOIRES en production, sinon les webhooks renvoient 503.');

H1('5. Étape C — Déployer l’interface sur Vercel (ou Render statique)');
P('Sur vercel.com : New Project → importer le dépôt → Root Directory = frontend. Configurer :');
CODE(`Framework Preset : Vite
Build Command   : npm run build    (Vercel détecte Vite : npm run build déjà inclus)
Output Directory: dist
Variables :
  VITE_API_URL=https://<sous-domaine-api>.onrender.com/api/v1

Attention : l’interface appelle ${''}l’API via API_BASE_URL de client.ts — dans un nouveau
déploiement, renseigner VITE_API_URL (par défaut, elle suppose l’API sur le même domaine ou le port 4000).`)
P('Sur Render (variante) : New → Static Site, Build = npm run build, Output = frontend/dist, même variable VITE_API_URL.');
P('CORS : app.ts autorise l’origine frontend. Mettre à jour la liste ALLOWED_ORIGINS (variable d’environnement du backend) avec l’URL Vercel finale, sinon les appels renverront des erreurs CORS.');

H1('6. Étape D — Premier lancement et tests d’acceptation');
CODE(`1. Ouvrir https://<api>.onrender.com/api/v1/health
   → {"data":{"database":"up"}} : la base répond.
2. Ouvrir l’interface, créer un compte client réel (OTP par e-mail reçu).
3. Cas 1 : client → demande de mission → agent call center → ordre de mission →
   prestataire → acompte (R2) → exécution → clôture + reçus.
4. Cas 2 : vendeur → publication → validation admin → /produits visible.
5. Cas 3 : entreprise → publicité → paiement Mobile Money SIMULÉ (affiché
   « DÉMONSTRATION » tant que les API MTN/Airtel réelles ne sont pas branchées)
   → reçu téléchargeable → publication → expiration automatique.
6. Cas 4 : la chaîne interne d agents (call center → opérations → finance → admin).
7. Cas 5 : administrateur principal — comptes internes, suspension,
   réinitialisation de mot de passe d un utilisateur, paramètres, audit.`)

H1('7. Paiements MTN / Airtel et reçus');
BULLET('Aujourd’hui : simulation de démonstration clairement identifiée (références SIMUL-*) ; aucun appel marchand réel n’est effectué. Les routes d’événements opérateurs (webhooks signés) existent et sont testées (idempotence R5, anti-rejeu 5 minutes).');
BULLET('Brancher les vraies API : obtenir les identifiants collecte (MTN MoMo Collections / Airtel Money Merchant) auprès des agrégateurs, puis remplacer la simulation par l’appel d’encaissement + envoi du webhook signé opérateur → le pipeline (double validation R4, écritures comptables, reçus PDF) reste inchangé.');
BULLET('Les reçus sont déjà émis en PDF réel (5 types VAL/OM/PAY/BNK/JRN, références continues) et vérifiables publiquement sur /verification-recu.');

H1('8. Checklist sécurité avant mise en production');
BULLET('✓ Aucun seed de démonstration en base prod ; les comptes internes réels sont créés par l’administrateur principal depuis l’interface (/utilisateur).');
BULLET('✓ changePassword de chaque compte au premier contact (le mot de passe de démo `allbusiness` doit disparaître).');
BULLET('✓ NODE_ENV=production, secrets JWT/OTP/webhooks en variables d’environnement longues et aléatoires, jamais dans le dépôt.');
BULLET('✓ HTTPS uniquement (Render et Vercel le fournissent), CORS limité au domaine frontend réel.');
BULLET('✓ Sauvegardes MySQL quotidien + test de restauration (écart acceptable : 24 h).');
BULLET('✓ Vérifier les limites de forfaits (rate limiting API, quota SMTP/sms).');
BULLET('✓ `/verification-recu` reste public (contrôle de reçu) ; toute autre lecture de document privé reste derrière le JWT.');

H1('9. Estimation des coûts (ordre de grandeur');
P('• Render Web Service starter : ~7 USD/mois ; base MySQL Clever Cloud xs : ~1,4 à 8 €/mois suivant usage ; Vercel statique : gratuit jusqu’à un usage raisonnable ; SMTP (SendGrid/resend free tier) : 0 à 20 USD ; SentDM : selon volume SMS. Total indicatif de départ : **10 à 40 USD/mois**.');

H1('10. Récapitulatif des commandes utiles');
CODE(`# Local
npm run dev            # API :4000 + interface :5170 en une commande
npm run migrate / seed # schéma + données (développement only)
npm run test           # 52 tests d'intégration contre MySQL réel
npm run build          # vérifie typage STRICT des 3 workspaces + bundle
# Production
npx tsx scripts/migrate.ts   # applique les migrations sur la base managée
npx tsx backend/src/server.ts     # point d'entrée API (Render : Start Command)
# → /api/v1/health pour le contrôle final`)

P('FIN DU DOCUMENT — en cas de doute : lire README.md (§4 Installation, §6 comptes de démo, §8 journal de session) et le guide de déploiement de Render/Vercel.');

doc.end();
stream.on('error', (e) => { console.error('ERREUR ÉCRITURE:', e); });
stream.on('finish', () => { console.log('PDF écrit :', OUT, fs.statSync(OUT).size, 'octets'); });
// garde le process en vie jusqu'à la fin réelle de l'écriture
setInterval(() => {}, 1000).unref && void 0;
const iv = setInterval(() => { if (fs.existsSync(OUT)) { clearInterval(iv); console.log('PDF prêt :', fs.statSync(OUT).size, 'octets'); } }, 250);
