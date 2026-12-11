# Mise en production sur Render — dépôt unique, variables, PostgreSQL

Ce document remplace la partie « dépôt Git » de `DEPLOIEMENT_RENDER.md` et répond aux trois
questions : **comment mettre front + backend dans un seul dépôt Git**, **quelles variables
coller dans Render**, et **faut-il passer à PostgreSQL (et comment)**.

Arborescence de référence (racine = dépôt = service Render) :

```
Projet_All_Business/
├── backend/          API Express (src, .env.production.example)
├── front/            workspace npm : frontend/ (Vite) + shared/ + database/ (migrations)
├── package.json      scripts setup / build / migrate / start
├── render.yaml       Blueprint Render
└── .env.production.example
```

État actuel constaté : le dépôt Git est encore **dans `front/`** (16 commits, remote
`git@github.com:marcdaice-web/AllBusiness.git`), et `backend/` est **hors dépôt**. Tant que
c'est le cas, Render ne déploie que le front : **il faut unifier le dépôt avant tout**.

---

## Partie 1 — Un seul dépôt Git (front + backend)

> **Note (état final)** : l'unification est faite et la branche déployée sur Render est
> **`master`**. Les mentions de `deploy-render` ci-dessous décrivent l'étape intermédiaire ;
> cette branche n'est plus utilisée (`render.yaml` pointe sur `master`).

### Pourquoi on ne peut pas simplement garder `front/.git`

Git ne gère pas deux racines : si on laisse `front/.git` et qu'on fait `git init` au-dessus,
le dossier `front/` devient un « dépôt imbriqué » (gitlink) et son contenu réel n'est plus
versionné. Et si on déplace `front/.git` à la racine, tous les chemins enregistrés
(`frontend/…`, `scripts/…`) ne correspondent plus : Git voit tout le projet comme supprimé.

### Méthode A — dépôt neuf à la racine (recommandée, 5 minutes, zéro risque)

On garde l'ancien dépôt de côté (renommé, jamais supprimé) et on crée une historique propre
contenant `backend/` + `front/`.

```bash
# 1. Se placer à la racine (le dossier qui contient backend/ ET front/)
cd /chemin/vers/Projet_All_Business
ls            # on doit voir : backend  front  package.json  render.yaml

# 2. Mettre l'ancien dépôt de côté (il reste récupérable sur le disque)
mv front/.git .git-front-sauvegarde

# 3. Créer le dépôt unique (branche master, comme le dépôt GitHub actuel)
git init -b master

# 4. Vérifier AVANT de committer ce qui va partir (aucun node_modules, .env, dist)
git add -A
git status --short | wc -l
git status --short | grep -E "node_modules|\.env$|\.env\.|/dist/" || echo "OK : rien de sensible"

# 5. Les fichiers indispensables au build doivent être suivis
git ls-files | grep -E "^(backend/package-lock\.json|front/package-lock\.json|package\.json|render\.yaml|backend/\.env\.production\.example)$"

# 6. Premier commit
git commit -m "chore: dépôt unique backend + front pour déploiement mono-serveur Render"

# 7. Relier le dépôt GitHub et pousser sur une branche dédiée (aucun force-push)
git remote add origin git@github.com:marcdaice-web/AllBusiness.git
git push -u origin master:deploy-render
```

Puis, sur GitHub : **Settings → Branches → Default branch = `deploy-render`**, et dans Render
choisir la branche `deploy-render`. Le `master` d'origine reste intact (retour arrière possible).

> Si tu préfères remplacer complètement l'ancien `master` (historique perdu côté GitHub) :
> `git push -u origin master --force`. À ne faire qu'en connaissance de cause.

### Méthode B — conserver l'historique des 16 commits

On rejoue l'ancienne historique **sous** `front/` avec `read-tree`, puis on ajoute le backend.

```bash
cd /chemin/vers/Projet_All_Business
mv front/.git .git-front-sauvegarde     # déjà fait en méthode A
git init -b master
git remote add legacy .git-front-sauvegarde
git fetch legacy master

# Importer l'ancienne arborescence à la racine dans front/
git merge -s ours --allow-unrelated-histories --no-commit legacy/master
git read-tree --prefix=front/ -u legacy/master

# L'ancienne historique contenait déjà un backend/ à sa racine : ne pas le dupliquer
git rm -r --cached front/backend 2>/dev/null || true
git commit -m "chore: importe l'historique front sous front/"

# Ajouter le backend réel (à la racine) + la configuration de déploiement
git add -A
git commit -m "chore: ajoute backend/ et la configuration Render"

# Vérifications : un seul backend/, pas de node_modules, lockfiles présents
git ls-files | grep -c "^backend/src/"          # > 0
git ls-files | grep "^front/backend/" | head    # doit être vide
git remote add origin git@github.com:marcdaice-web/AllBusiness.git
git push -u origin master:deploy-render
```

### Après le push — pièges à éviter

| Piège | Conséquence | Parade |
|---|---|---|
| `front/.git` laissé en place | `front/` non versionné, front absent du build | `mv front/.git …` (étapes ci-dessus) |
| `.env` commité | fuite de secrets | `.gitignore` racine (déjà en place), contrôler l'étape 4 |
| `node_modules` / `dist` commités | clone et build très lents | ignorés par le `.gitignore` racine |
| `package-lock.json` absent | `npm ci` échoue → build cassé | `backend/package-lock.json` **et** `front/package-lock.json` doivent être suivis |
| Ancien dépôt supprimé trop vite | plus de retour arrière | garder `.git-front-sauvegarde` (ignoré) jusqu'après le 1er déploiement réussi |

Une fois le déploiement validé :

```bash
rm -rf .git-front-sauvegarde
```

> `front/.gitignore` ignore `*.mjs`, `*.pdf`, `*.png`… Ces règles ne s'appliquent plus au
> niveau racine (seul `.gitignore` racine compte), sauf si un fichier est déjà suivi.
> `front/scripts/dev.mjs` était déjà suivi : il le reste.

---

## Partie 2 — Variables à coller dans Render

Service : **New → Web Service**, Root Directory **vide** (racine du dépôt), Runtime **Node**,
Build Command `npm run setup && npm run build`,
Start Command `npm run migrate; npm run start` (migrate non bloquant pour pouvoir déployer le backend avant la base),
Health Check Path `/api/v1/health`, disque **5 Go monté sur `/var/data`**.

### Générer les secrets (avant de remplir l'écran Render)

```bash
openssl rand -hex 32   # JWT_SECRET
openssl rand -hex 32   # MTN_WEBHOOK_SECRET
openssl rand -hex 32   # AIRTEL_WEBHOOK_SECRET
```

(ou bouton **Generate** de Render sur chaque ligne secrète)

### 2.1 Obligatoires — le serveur refuse de démarrer sans elles

| Variable | Valeur à coller | Remarque |
|---|---|---|
| `NODE_ENV` | `production` | active les garde-fous |
| `JWT_SECRET` | 64 caractères hex (commande ci-dessus) | ≥ 32 caractères, interdit de garder `dev-only-secret-change-me` |
| `PUBLIC_APP_URL` | `https://all-business.onrender.com` | l'URL réelle du service, en **https** |
| `CORS_ORIGIN` | `https://all-business.onrender.com` | même valeur que ci-dessus |
| `DB_HOST` | *(fourni par l'hébergeur MySQL)* | |
| `DB_PORT` | `3306` | `5432` si PostgreSQL |
| `DB_USER` | *(idem)* | |
| `DB_PASSWORD` | *(idem)* | |
| `DB_NAME` | `all_business` | |
| `DB_SSL` | `true` | `false` seulement en réseau local |
| `STORAGE_DIR` | `/var/data/storage` | doit être sur le disque, sinon uploads perdus |
| `MTN_WEBHOOK_SECRET` | 64 caractères hex | sinon webhooks MTN refusés (fail-closed) |
| `AIRTEL_WEBHOOK_SECRET` | 64 caractères hex | idem Airtel |

### 2.2 Recommandées — comportement métier en production

| Variable | Valeur |
|---|---|
| `JWT_EXPIRES_IN` | `8h` |
| `OTP_CHANNEL` | `email` |
| `MAIL_CHANNEL` | `smtp` |
| `SMS_CHANNEL` | `log` (réel : `sentdm`, une fois la clé fournie) |
| `DEFAULT_COMMISSION_RATE_PCT` | `5` |
| `DEFAULT_DUAL_VALIDATION_THRESHOLD` | `500000` |
| `RATE_LIMIT_WINDOW_MS` | `60000` |
| `RATE_LIMIT_MAX` | `300` |

### 2.3 Optionnelles — à laisser vides si non utilisées

`SMTP_HOST`, `SMTP_PORT` (`587`), `SMTP_SECURE` (`false`), `SMTP_USER`, `SMTP_PASS` —
sans SMTP valide, les OTP ne partent pas : à configurer avant d'ouvrir au public.
`SENT_DM_API_KEY`, `SENT_DM_WEBHOOK_SECRET`, `SENT_DM_TEMPLATE_NAME`, `SENT_DM_SENDER_ID`
(vides = messages journalisés, rien n'est envoyé).
`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` (connexion Google).
`FRONTEND_DIST` (laisser vide : détection automatique de `front/frontend/dist`).

### 2.4 À ne PAS définir dans Render

| Variable | Raison |
|---|---|
| `PORT` | Render l'injecte ; une valeur figée casse le routage |
| `VITE_API_URL` | doit rester non défini → le front appelle `/api/v1` en relatif |
| `TEST_DB_NAME` | seulement pour les tests locaux |
| `DB_*` de dev locaux | ne jamais recopier `127.0.0.1` / `root` |

### 2.5 Récapitulatif copier-coller (bloc de référence)

```
NODE_ENV=production
PUBLIC_APP_URL=https://all-business.onrender.com
CORS_ORIGIN=https://all-business.onrender.com
JWT_SECRET=…
JWT_EXPIRES_IN=8h
DB_HOST=…
DB_PORT=3306
DB_USER=…
DB_PASSWORD=…
DB_NAME=all_business
DB_SSL=true
STORAGE_DIR=/var/data/storage
MTN_WEBHOOK_SECRET=…
AIRTEL_WEBHOOK_SECRET=…
OTP_CHANNEL=email
MAIL_CHANNEL=smtp
SMS_CHANNEL=log
SMTP_HOST=…
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=…
SMTP_PASS=…
DEFAULT_COMMISSION_RATE_PCT=5
DEFAULT_DUAL_VALIDATION_THRESHOLD=500000
RATE_LIMIT_WINDOW_MS=60000
RATE_LIMIT_MAX=300
```

---

## Partie 3 — MySQL ou PostgreSQL ?

**Réponse courte : oui, tu peux transformer en PostgreSQL, mais ce n'est pas un réglage de
configuration — c'est une migration de code. Et tu n'es pas obligé de la faire maintenant.**

Render n'héberge que **PostgreSQL**, pas MySQL. Deux voies :

| | Voie 1 — MySQL externe | Voie 2 — PostgreSQL natif |
|---|---|---|
| Travail | 0 (config actuelle) | ~3 à 5 jours |
| Déploiement | possible dès aujourd'hui | après migration |
| Base | Aiven, Clever Cloud, Railway, PlanetScale… | Render Postgres, Neon, Supabase |
| Avantage | rien à coder | un seul fournisseur, sauvegardes intégrées, TLS géré |
| Risque | dépendance à un 2ᵉ fournisseur, offres gratuites limitées dans le temps | régressions SQL silencieuses |

### Voie 1 — déployer tout de suite en MySQL (recommandé)

1. Créer une base MySQL 8 chez un hébergeur externe (Aiven a une offre gratuite, TLS
   obligatoire ; vérifier les conditions actuelles, elles changent souvent).
2. Autoriser l'accès depuis Internet ou depuis les IP Render, récupérer hôte/port/utilisateur/
   mot de passe/nom de base.
3. Renseigner `DB_*` + `DB_SSL=true` dans Render (Partie 2).
4. Laisser `render.yaml` tel quel : `npm run migrate` crée les 77 tables au premier démarrage.
5. Migrer vers PostgreSQL **plus tard**, sur une branche, une fois le site en ligne.

### Voie 2 — conversion PostgreSQL : le coût réel

Mesuré sur ce dépôt :

| Élément | Volume |
|---|---|
| Fichiers de migration SQL | **77** (~2 080 lignes) |
| Fichiers backend contenant du SQL | **36** |
| Fichiers avec syntaxe MySQL-only | **17** (`INSERT IGNORE` ×21, `GROUP_CONCAT` ×10, `ON DUPLICATE KEY` ×8, `DATE_FORMAT` ×7) |
| `AUTO_INCREMENT` | 69 |
| `ENUM(…)` | 82 |
| `UNSIGNED` | 228 |
| `DATETIME` | 145 |
| `TINYINT` (dont booléens) | 14 |
| Colonnes `JSON` | 14 |
| `CURRENT_TIMESTAMP ON UPDATE` | 27 |
| `UNIQUE KEY nom (col)` | 52 |
| Index `KEY nom (col)` | plusieurs centaines |
| Blocs `DELIMITER` (triggers) | 7 |

Ce n'est donc pas un `sed` unique : les triggers MySQL doivent être réécrits en PL/pgSQL et
les requêtes applicatives relues une par une.

#### Étapes concrètes

**0. Filet de sécurité**

```bash
git tag pre-postgres            # état MySQL déployable
mysqldump -h … -u … -p all_business > sauvegarde-avant-postgres.sql
git switch -c feat/postgres
```

**1. Créer la base PostgreSQL**
Render → **New → Postgres** (même région que le service web), puis copier la
*External Connection String*. Neon/Supabase conviennent aussi (offre gratuite).
Ne jamais utiliser l'URL `Internal` depuis ta machine locale.

**2. Remplacer le driver**

```bash
npm --prefix backend i pg
npm --prefix backend i -D @types/pg
npm --prefix backend rm mysql2
```

**3. Adapter `backend/src/config/database.ts`**

Le reste du code appelle `query(sql, params)` avec des `?` : on garde la même signature et on
traduit les marqueurs, ce qui évite de réécrire 36 fichiers.

```ts
import pg from 'pg';
import { env } from './env.js';

pg.types.setTypeParser(1700, (v) => Number(v)); // NUMERIC → number (montants FCFA)
pg.types.setTypeParser(20, (v) => Number(v));   // BIGINT  → number

export const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: env.DB_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
  max: 10,
});

/** « ? » (mysql2) → « $1, $2… » (pg), sans toucher aux ? situés dans les chaînes SQL. */
function toPg(sql: string): string {
  let n = 0, out = '', quote: string | null = null;
  for (let i = 0; i < sql.length; i++) {
    const c = sql[i];
    if (quote) {
      if (c === quote) quote = null;
      out += c; continue;
    }
    if (c === "'" || c === '"') { quote = c; out += c; continue; }
    if (c === '?') { n += 1; out += `$${n}`; continue; }
    out += c;
  }
  return out;
}

export async function query<T>(sql: string, params: unknown[] = []): Promise<T[]> {
  const res = await pool.query(toPg(sql), params);
  return res.rows as T[];
}

export async function execute(conn: null, sql: string, params: unknown[] = []) {
  const res = await pool.query(toPg(sql), params);
  return { insertId: res.rows[0]?.id as number, affectedRows: res.rowCount ?? 0 };
}
```

`withTransaction` / `selectForUpdate` passent de `conn.beginTransaction()` à
`BEGIN` / `COMMIT` / `ROLLBACK` exécutés avec `pool.query`.

**4. Convertir le DDL des 77 migrations**

Copier `front/database/migrations/` vers `front/database/migrations-pg/`, puis appliquer :

| MySQL | PostgreSQL |
|---|---|
| `INT UNSIGNED AUTO_INCREMENT PRIMARY KEY` | `SERIAL PRIMARY KEY` |
| `BIGINT UNSIGNED AUTO_INCREMENT` | `BIGSERIAL` |
| `INT UNSIGNED` / `BIGINT UNSIGNED` | `INTEGER` / `BIGINT` |
| `ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 …` | *(supprimer toute la fin de ligne)* |
| `DATETIME` | `TIMESTAMP` (ou `TIMESTAMPTZ` si fuseaux) |
| `TINYINT(1)` | `BOOLEAN` |
| `TINYINT` | `SMALLINT` |
| `JSON` | `JSONB` |
| `LONGTEXT` / `MEDIUMTEXT` | `TEXT` |
| `ON UPDATE CURRENT_TIMESTAMP` | trigger `BEFORE UPDATE` (PL/pgSQL) |
| `ON DUPLICATE KEY UPDATE c = VALUES(c)` | `ON CONFLICT (clé) DO UPDATE SET c = EXCLUDED.c` |
| `INSERT IGNORE` | `INSERT … ON CONFLICT DO NOTHING` |
| `ENUM('a','b')` | `TEXT CHECK (col IN ('a','b'))` (ou un type `CREATE TYPE`) |
| `id BIGINT AUTO_INCREMENT` | `id BIGSERIAL` (ou `GENERATED ALWAYS AS IDENTITY`) |
| `UNIQUE KEY nom (col)` | `CONSTRAINT nom UNIQUE (col)` |
| `KEY nom (col)` | `CREATE INDEX nom ON table (col);` |
| `GROUP_CONCAT(x)` | `STRING_AGG(x, ',')` |
| `IFNULL(a,b)` | `COALESCE(a,b)` |
| `DATE_FORMAT(d,'%Y-%m')` | `to_char(d,'YYYY-MM')` |
| `NOW()` / `CURDATE()` | `NOW()` / `CURRENT_DATE` |
| `LIKE` insensible à la casse (`utf8mb4_unicode_ci`) | `ILIKE` |
| `DELIMITER $$ … CREATE TRIGGER` (7 blocs) | `CREATE FUNCTION … RETURNS trigger LANGUAGE plpgsql;` + `CREATE TRIGGER` |

Astuce mécanique (à relire fichier par fichier, jamais à l'aveugle) :

```bash
cd front/database
cp -r migrations migrations-pg
sed -i -E 's/ENGINE=InnoDB[^;]*;/;/gI; s/ AUTO_INCREMENT//gI; s/DATETIME/TIMESTAMP/gI; s/LONGTEXT/TEXT/gI; s/BIGINT UNSIGNED/BIGINT/gI; s/INT UNSIGNED/INTEGER/gI' migrations-pg/*.sql
grep -rniE "unsigned|auto_increment|engine=|tinyint|json|duplicate|delimiter|on update" migrations-pg | head -40
```

Après cette passe mécanique il ne reste plus d'`ENGINE=`, d'`UNSIGNED` ni d'`AUTO_INCREMENT`,
**mais le SQL n'est pas encore valide pour PostgreSQL**. Il reste à traiter à la main :

- les colonnes `id` (69) : `BIGSERIAL` / `GENERATED ALWAYS AS IDENTITY` ;
- les 82 `ENUM(...)` : `TEXT` + `CHECK`, ou un type dédié ;
- les 52 `UNIQUE KEY nom (col)` → `CONSTRAINT nom UNIQUE (col)` et les `KEY nom (col)` →
  `CREATE INDEX` séparés ;
- les 27 `ON UPDATE CURRENT_TIMESTAMP` : une seule fonction trigger `set_updated_at()`
  réutilisée par 27 triggers (≈ 25 lignes de PL/pgSQL au total) ;
- les 14 `TINYINT(1)` → `BOOLEAN`, les 14 colonnes `JSON` → `JSONB` ;
- les 7 blocs `DELIMITER` (triggers métier) : réécriture manuelle en `LANGUAGE plpgsql`.

**5. Adapter `front/scripts/migrate.ts`**
Driver `pg` au lieu de `mysql2`, suppression du `CREATE DATABASE` (la base existe déjà),
`CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ
DEFAULT NOW())` inchangé, exécution de chaque fichier dans une transaction
(`BEGIN` … `COMMIT`) pour qu'une migration ratée ne laisse pas la base à moitié convertie.

**6. Repasser le SQL applicatif**
Les 17 fichiers signalés : `INSERT IGNORE` → `ON CONFLICT DO NOTHING`,
`ON DUPLICATE KEY UPDATE` → `ON CONFLICT (…) DO UPDATE`, `GROUP_CONCAT` → `STRING_AGG`,
`DATE_FORMAT` → `to_char`. Vérifier au passage les comparaisons de booléens
(`TINYINT(1)` renvoyait `0/1`, `BOOLEAN` renvoie `true/false`) : le front peut attendre `0/1`.

**7. Reprendre les données (si tu en as en production)**

```bash
pgloader mysql://user:pass@host/all_business postgresql://user:pass@host/all_business
```

**8. Vérifier**

```bash
npm --prefix front run typecheck
npm --prefix front run migrate      # sur la base PostgreSQL vierge
npm --prefix front run test         # adapter TEST_DB_NAME / le setup de test
npm run build
curl -s https://…/api/v1/health     # database: "up"
```

Parcours à re-tester manuellement : inscription + OTP, création de demande, mission,
paiement/échéancier, commission, reçu PDF, export Excel, upload KYC (stockage), messagerie.

**9. Basculer Render**
Remplacer `DB_HOST`/`DB_PORT`/`DB_USER`/`DB_PASSWORD`/`DB_NAME` par `DATABASE_URL`
(connection string PostgreSQL) et garder `DB_SSL=true`. Redéployer.

**10. Retour arrière**
Le tag `pre-postgres` et `sauvegarde-avant-postgres.sql` permettent de revenir en quelques
minutes : `git switch master`, redéploiement, base MySQL intacte.

### Recommandation

Déploie **cette semaine en MySQL** (Voie 1) : c'est la seule façon de ne pas bloquer la mise
en ligne sur une migration de code. La conversion PostgreSQL se planifie ensuite comme un
chantier séparé, sur une branche, avec la base MySQL conservée jusqu'à validation complète.

---

## Partie 4 — Checklist après déploiement

- [ ] `https://…/api/v1/health` → `200` avec `database: "up"`
- [ ] logs Render : aucun `frontend.dist-missing`, aucun avertissement de config
- [ ] `/` et `/login` s'affichent, un refresh direct sur `/login` fonctionne (fallback SPA)
- [ ] le CSS/JS se charge (pas de 404 sur `/assets/…`)
- [ ] inscription + OTP reçus (si SMTP configuré)
- [ ] upload d'un justificatif, puis redéploiement : le fichier est toujours là (disque)
- [ ] `npm run migrate` idempotent : deuxième déploiement sans erreur

---

## Partie 5 — Dépannage du build Render (erreurs déjà rencontrées)

| Message dans les logs Render | Cause | Correction |
|---|---|---|
| `npm error Missing script: "setup"` | Render déployait `master` alors qu'il ne contenait que l'ancien front (commit `d45aaea`) | Corrigé : `master` contient désormais le dépôt unifié (`backend/`, `front/`, `package.json`, `render.yaml`) |
| `Cannot find module 'mysql2/promise'` (pendant `npm run typecheck`) | `front/scripts/{migrate,seed,backup}.ts` importent `mysql2`, qui n'était déclaré que dans le backend | Corrigé : `mysql2` est une dépendance de `front/package.json` (commit `d1d90aa`) |
| `Missing script: "start"` / `Cannot find module 'tsx'` | mauvais répertoire racine ou branche | Root Directory **vide**, branche `master` |
| `EACCES: permission denied, mkdir '/var/data/storage'` | `STORAGE_DIR=/var/data/storage` est le chemin du **disque persistant Render**, mais aucun disque n'est monté sur `/var/data` : le dossier n'est pas créable | Ajouter le disque (service → **Disks → Add Disk**, mount path `/var/data`, 1–5 Go). Pour un test sans persistance : `STORAGE_DIR=./storage`. Depuis le correctif, l'API démarre quand même en repli sur `./storage` avec un avertissement |
| Build OK, puis `ERREUR MIGRATION: Server requested authentication using caching_sha2_password, which needs the server's RSA public key…` | MySQL 8/9 authentifie en `caching_sha2_password` : sans TLS, le client doit récupérer la clé publique RSA du serveur. `backend/src/config/database.ts` gérait `DB_SSL`, mais `scripts/migrate.ts` et `scripts/seed.ts` ouvraient une connexion **sans TLS ni `allowPublicKeyRetrieval`** | Corrigé : module `front/scripts/db-connection.ts` (TLS si `DB_SSL=true`, sinon `allowPublicKeyRetrieval`) |

Rappel de l'état publié : branche `master` = dépôt unifié (`backend/`, `front/`,
`package.json`, `render.yaml` à la racine). C'est la seule branche à déployer.

Vérification locale avant de relancer un déploiement :

```bash
git clone -b master https://github.com/marcdaice-web/AllBusiness.git /tmp/verif
cd /tmp/verif
npm run setup   # installe front + backend (npm ci)
npm run build   # vite build + typecheck des 3 projets
```

Si ces deux commandes passent, le build Render passera. Un échec au démarrage vient presque
toujours de l'accès à la base MySQL (variables `DB_*`, TLS, autorisation réseau de l'IP Render).
