# Déploiement mono-serveur sur Render — ALL BUSINESS

Un seul service web : Express sert **l'API `/api/v1`** et **le frontend React compilé**
(fichiers statiques + routes SPA). Pas de second service, pas de Nginx.

```
Projet_All_Business/          ← racine du dépôt Git ET du service Render
├── backend/                  ← API Express (source TypeScript, exécutée par tsx)
├── front/                    ← workspace npm : frontend/ (Vite) + shared/
│   ├── frontend/dist/        ← build du front, servi par Express
│   ├── database/             ← migrations + seeds
│   └── scripts/migrate.ts
├── package.json              ← scripts de déploiement (setup / build / migrate / start)
├── render.yaml               ← Blueprint Render
└── .env.production.example
```

## 1. Prérequis indispensable : un seul dépôt Git

Render déploie **un dépôt Git** : `backend/` et `front/` doivent se trouver à sa racine.
Le dépôt historique (`front/.git`, 16 commits) ne contient que le front : c'est lui qui
produit l'erreur `npm error Missing script: "setup"` au build, car il n'a pas le
`package.json` de la racine (Render a déployé `master` = ancien commit front-only).

Le dépôt unifié est déjà créé à la racine du projet (commit unique, `backend/src` +
`front/` + `package.json` + `render.yaml` versionnés). Il ne reste qu'à **pousser ce
commit sur une branche dédiée**, sans réécrire `master` :

```bash
cd Projet_All_Business
git status                     # doit être propre
git push -u origin master
```

Puis, dans Render (ou dans `render.yaml`), mettre **Branch = `master`** et
**Root Directory vide**. Le `master` d'origine reste intact (retour arrière immédiat).

> Le répertoire `front/.git` a été déplacé en `.git-front-sauvegarde/` (ignoré par Git).
> Ne pas le remettre en place : deux racines Git imbriquées cassent le build.
> Procédure détaillée et tableau des pièges : `MISE_EN_PRODUCTION_RENDER.md`, Partie 1.

## 2. Base MySQL

Render n'héberge pas MySQL. Utiliser une base MySQL 8 externe (Aiven, PlanetScale,
Railway, Clever Cloud…) et récupérer hôte, port, utilisateur, mot de passe, nom de base.
Mettre `DB_SSL=true` si l'hébergeur impose TLS (cas de la plupart des offres managées).

## 3. Service Render

### Option A — Blueprint (`render.yaml`)

1. Render → **New → Blueprint**, sélectionner le dépôt.
2. Renseigner les variables marquées `sync: false` (voir tableau §4).
3. Le blueprint crée le service web, le disque persistant et le health check.

### Option B — Service manuel

| Réglage | Valeur |
|---|---|
| Type | Web Service |
| Runtime | Node |
| Root Directory | *(vide — racine du dépôt)* |
| Build Command | `npm run setup && npm run build` |
| Start Command | `npm run migrate; npm run start` (migrate non bloquant — base déployée plus tard) |
| Health Check Path | `/api/v1/health` |
| Disk | montage `/var/data`, 5 Go (stockage des justificatifs) |

Détail des commandes :

- `setup` → `npm ci --include=dev` dans `front/` (workspaces `frontend` + `shared`) et dans
  `backend/`. `--include=dev` est indispensable : `NODE_ENV=production` est déjà défini
  pendant le build, et Vite/TypeScript sont des dépendances de développement.
- `build` → `tsc` (front, back, tests) puis `vite build` → `front/frontend/dist`.
- `migrate` → applique les migrations SQL non encore jouées (idempotent).
- `start` → `tsx backend/src/server.ts` ; Express sert `/api/v1`, `front/frontend/dist`
  et renvoie `index.html` sur les routes SPA (React Router).
- `PORT` est fourni par Render, ne pas le définir.

## 4. Variables d'environnement à saisir dans Render

### Obligatoires

| Variable | Exemple | Rôle |
|---|---|---|
| `NODE_ENV` | `production` | Active les garde-fous de production |
| `PUBLIC_APP_URL` | `https://all-business.onrender.com` | Liens de vérification, QR des reçus, e-mails |
| `CORS_ORIGIN` | `https://all-business.onrender.com` | Origines autorisées (même URL publique) |
| `DB_HOST` | `mysql-xxx.aivencloud.com` | Base MySQL externe |
| `DB_PORT` | `3306` | Port MySQL |
| `DB_USER` | `all_business` | Utilisateur dédié (pas root) |
| `DB_PASSWORD` | *(secret)* | Mot de passe de la base |
| `DB_NAME` | `all_business` | Nom de la base |
| `JWT_SECRET` | `openssl rand -hex 32` | 32 caractères minimum, sinon refus au démarrage |
| `STORAGE_DIR` | `/var/data/storage` | Disque persistant (KYC, preuves, avatars) |
| `MTN_WEBHOOK_SECRET` | *(secret HMAC)* | Webhook MTN (requis pour encaisser) |
| `AIRTEL_WEBHOOK_SECRET` | *(secret HMAC)* | Webhook Airtel (requis pour encaisser) |

### Recommandées / selon les intégrations

| Variable | Défaut | Rôle |
|---|---|---|
| `DB_SSL` | `false` | `true` pour une base managée exigeant TLS |
| `JWT_EXPIRES_IN` | `8h` | Durée du jeton d'accès |
| `OTP_CHANNEL` | `log` | `email` en production |
| `MAIL_CHANNEL` | `log` | `smtp` pour de vrais envois |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_SECURE` / `SMTP_USER` / `SMTP_PASS` | — | Requis si `MAIL_CHANNEL=smtp` |
| `SENT_DM_API_KEY` / `SENT_DM_WEBHOOK_SECRET` / `SENT_DM_TEMPLATE_NAME` / `SENT_DM_SENDER_ID` | vide | SMS/WhatsApp/RCS ; vide = messages journalisés |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | vide | Bouton « continuer avec Google » |
| `DEFAULT_COMMISSION_RATE_PCT` | `5` | Règle métier par défaut |
| `DEFAULT_DUAL_VALIDATION_THRESHOLD` | `500000` | Seuil de double validation (FCFA) |
| `RATE_LIMIT_WINDOW_MS` / `RATE_LIMIT_MAX` | `60000` / `300` | Limitation de débit |
| `SMS_CHANNEL` | `log` | Conservé pour compatibilité |
| `FRONTEND_DIST` | détection auto | Chemin du build front, seulement si arborescence différente |
| `TEST_DB_NAME` | `all_business_test` | Utilisée uniquement par les tests |

### À ne PAS définir

- `PORT` : Render l'injecte automatiquement.
- `VITE_API_URL` : le front appelle `/api/v1` en relatif, donc la même origine.
  Une URL absolue casserait le mono-serveur et les cookies de session.

## 5. Après le premier déploiement

1. Les logs doivent afficher `server.started` puis l'absence de `frontend.dist-missing`.
2. `GET https://<service>.onrender.com/api/v1/health` → `200` et `database: "up"`.
3. Ouvrir l'URL : l'interface se charge ; rafraîchir `/login` renvoie bien la SPA.
4. Mettre `PUBLIC_APP_URL` / `CORS_ORIGIN` à l'URL réelle puis redéployer.
5. Ne jamais lancer `npm run seed` en production (comptes de démonstration).
6. Webhooks opérateurs : `https://<service>/api/v1/payments/webhooks/...` et
   `https://<service>/api/v1/messaging/webhooks` (signature HMAC sur le corps brut).

## 6. Mise à jour

```bash
git push
```

Render relance `setup`, `build`, `migrate` puis `start`. Sans disque persistant,
les fichiers de `STORAGE_DIR` sont perdus à chaque déploiement.
