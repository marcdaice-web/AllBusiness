import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Express } from 'express';
import cors from 'cors';
import { env } from './config/env.js';
import { logger } from './common/utils/logger.js';
import { apiRouter } from './routes/index.js';
import { providerWebhooksRouter } from './modules/payments/provider-webhooks.routes.js';
import { sentdmWebhookRouter } from './modules/messaging/sentdm-webhook.routes.js';
import { requestId } from './common/middlewares/context.js';
import { errorHandler, notFound } from './common/middlewares/error-handler.middleware.js';
import { rateLimit } from './common/middlewares/rate-limit.middleware.js';

const here = path.dirname(fileURLToPath(import.meta.url));

/**
 * Répertoire du frontend compilé. En déploiement mono-serveur (Render), la même
 * instance Express sert l'API `/api/v1`, les fichiers statiques et les routes SPA.
 * `FRONTEND_DIST` permet de forcer le chemin ; sinon on détecte l'arborescence.
 */
function resolveFrontendDist(): string | null {
  const candidates = [
    env.FRONTEND_DIST.trim(),
    path.resolve(here, '../../front/frontend/dist'),
    path.resolve(here, '../../frontend/dist'),
  ].filter(Boolean);
  return candidates.find((dir) => fs.existsSync(path.join(dir, 'index.html'))) ?? null;
}

export function createApp(): Express {
  const app = express();

  app.disable('x-powered-by');
  // Derrière le proxy Render : req.ip reflète le client réel (limitation de débit).
  if (env.NODE_ENV === 'production') app.set('trust proxy', 1);
  app.use(requestId);
  app.use(
    cors({
      origin: env.CORS_ORIGIN
        ? env.CORS_ORIGIN.split(',').map((o) => o.trim()).filter(Boolean)
        : ['http://localhost:5170', 'http://127.0.0.1:5170', 'http://192.168.100.3:5170'],
      credentials: true,
    }),
  );
  app.use(rateLimit());

  // Webhooks opérateurs AVANT express.json() : ils exigent le corps BRUT signé (HMAC).
  app.use('/api/v1/payments/webhooks', providerWebhooksRouter);
  // Webhook SentDM (livraisons SMS/WhatsApp/RCS) : signature HMAC sur le corps BRUT.
  app.use('/api/v1/messaging/webhooks', sentdmWebhookRouter);

  app.use(express.json({ limit: '1mb' }));

  // Le préfixe /api/v1 est celui documenté dans la référence API (§20).
  app.use('/api/v1', apiRouter);

  // Interface React compilée servie par le même service (déploiement mono-serveur).
  // AUCUN document privé n'y est servi : les justificatifs restent derrière l'API (§17.5, §21.3).
  const distDir = resolveFrontendDist();
  if (distDir) {
    app.use(
      express.static(distDir, {
        index: false,
        maxAge: '1h',
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('index.html')) res.setHeader('Cache-Control', 'no-cache');
        },
      }),
    );
    // Routes SPA (React Router) : tout GET hors API renvoie index.html.
    app.get('*', (req, res, next) => {
      if (req.path === '/api' || req.path.startsWith('/api/')) return next();
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    logger.warn('frontend.dist-missing', {
      message: 'Frontend compilé introuvable : l\'API démarre sans servir l\'interface (exécuter npm run build).',
    });
  }

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
