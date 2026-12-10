# Déploiement en production — ALL BUSINESS

Ce guide décrit la mise en production sur un serveur Linux (Ubuntu 22.04+). Adapter les chemins et
noms de domaine selon l'environnement.

## 1. Prérequis

- Node.js ≥ 20, npm ≥ 10
- MySQL 8 (instance dédiée ou managée)
- Nginx (reverse proxy + TLS)
- `pm2` ou `systemd` pour garder l'API active
- Un utilisateur système dédié (`allbusiness`) et un répertoire d'application (ex. `/opt/all-business`)

## 2. Récupération du code

```bash
git clone <repo> /opt/all-business
cd /opt/all-business
npm ci
```

## 3. Base de données

Créer la base et un utilisateur dédié :

```sql
CREATE DATABASE all_business CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'all_business'@'localhost' IDENTIFIED BY 'MOT_DE_PASSE_FORT';
GRANT ALL PRIVILEGES ON all_business.* TO 'all_business'@'localhost';
FLUSH PRIVILEGES;
```

Appliquer les migrations (sans seeds de démonstration en production) :

```bash
cp backend/.env.production.example backend/.env
# Éditer backend/.env : DB_*, JWT_SECRET, SMTP, CORS_ORIGIN, PUBLIC_APP_URL, STORAGE_DIR
npm run migrate
```

> Ne pas exécuter `npm run seed` en production : les comptes de démonstration (`@allbusiness`)
> sont interdits en production (voir README §7).

## 4. Construction du frontend

```bash
npm run build --workspace frontend
```

Les fichiers statiques sont générés dans `frontend/dist/`.

## 5. Configuration de l'API

Vérifier au minimum :

- `NODE_ENV=production`
- `JWT_SECRET` généré (`openssl rand -hex 32`)
- `MTN_WEBHOOK_SECRET` et `AIRTEL_WEBHOOK_SECRET` renseignés (fail-closed sinon)
- `CORS_ORIGIN` = URL publique de l'interface
- `PUBLIC_APP_URL` = URL publique (liens de reçus et QR)
- `STORAGE_DIR` = chemin persistant et sauvegardé

Créer le répertoire de stockage :

```bash
sudo mkdir -p /var/lib/all-business/storage
sudo chown -R allbusiness:allbusiness /var/lib/all-business
```

## 6. Démarrage de l'API

Avec pm2 :

```bash
pm2 start "npm run start --workspace backend" --name all-business-api
pm2 save
pm2 startup
```

Vérifier la santé :

```bash
curl http://127.0.0.1:4000/api/v1/health
```

## 7. Reverse proxy Nginx

Exemple de configuration (`/etc/nginx/sites-available/all-business`) :

```nginx
server {
    listen 80;
    server_name allbusiness.cg www.allbusiness.cg;

    root /opt/all-business/frontend/dist;
    index index.html;

    location /api/ {
        proxy_pass http://127.0.0.1:4000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location / {
        try_files $uri $uri/ /index.html;
    }
}
```

Activer et recharger :

```bash
sudo ln -s /etc/nginx/sites-available/all-business /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl reload nginx
```

## 8. TLS (HTTPS)

```bash
sudo apt install certbot python3-certbot-nginx
sudo certbot --nginx -d allbusiness.cg -d www.allbusiness.cg
```

Mettre à jour `CORS_ORIGIN` et `PUBLIC_APP_URL` avec `https://`.

## 9. Sauvegardes

- Base MySQL : `npm run backup` (sortie dans `storage/backups/`) ou `mysqldump` planifié (cron).
- Répertoire `STORAGE_DIR` : sauvegarde régulière (documents KYC, avatars, pièces).

## 10. Vérifications post-déploiement

- `npm run typecheck` et `npm test` passent sur la machine de build.
- `GET /api/v1/health` renvoie 200.
- Connexion avec un compte administrateur créé manuellement (pas de compte démo).
- Envoi d'un e-mail de test (OTP) si SMTP configuré.
- Webhook opérateur testé en environnement de staging avant production.

## 11. Mise à jour

```bash
cd /opt/all-business
git pull
npm ci
npm run migrate
npm run build --workspace frontend
pm2 restart all-business-api
```
