import express, { type Express } from 'express';
import cors from 'cors';
import { apiRouter } from './routes/index.js';
import { providerWebhooksRouter } from './modules/payments/provider-webhooks.routes.js';
import { sentdmWebhookRouter } from './modules/messaging/sentdm-webhook.routes.js';
import { requestId } from './common/middlewares/context.js';
import { errorHandler, notFound } from './common/middlewares/error-handler.middleware.js';
import { rateLimit } from './common/middlewares/rate-limit.middleware.js';

export function createApp(): Express {
  const app = express();

  app.disable('x-powered-by');
  app.use(requestId);
  app.use(
    cors({
      origin: process.env.CORS_ORIGIN?.split(',').map((o) => o.trim()).filter(Boolean) ?? ['http://localhost:5170', 'http://127.0.0.1:5170', 'http://192.168.100.3:5170'],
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

  // Les fichiers du frontend sont statiques ; AUCUN document privé n'y est servi (§17.5, §21.3).
  app.use(notFound);
  app.use(errorHandler);
  return app;
}
