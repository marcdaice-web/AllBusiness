import { Router } from 'express';
import { pool } from '../config/database.js';
import { env, dbName } from '../config/env.js';

export const healthRouter = Router();

/** GET /api/v1/health — contrôle de santé : base et configuration. */
healthRouter.get('/', async (_req, res) => {
  let database: 'up' | 'down' = 'down';
  try {
    await pool.query('SELECT 1');
    database = 'up';
  } catch {
    database = 'down';
  }
  // Liveness : le service répond 200 tant qu'il tourne, même sans base de données,
  // pour que Render ne redémarre pas l'instance avant que la base MySQL soit déployée.
  // L'état réel de la base reste dans le corps (status/database) pour le diagnostic.
  res.status(200).json({
    success: true,
    data: {
      service: 'all-business-api',
      status: database === 'up' ? 'ok' : 'degraded',
      database,
      databaseName: dbName,
      environment: env.NODE_ENV,
      timestamp: new Date().toISOString(),
    },
  });
});
