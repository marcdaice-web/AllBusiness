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
  res.status(database === 'up' ? 200 : 503).json({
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
