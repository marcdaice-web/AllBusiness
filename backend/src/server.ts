import { createApp } from './app.js';
import { env } from './config/env.js';
import { pool } from './config/database.js';
import { logger } from './common/utils/logger.js';

async function main(): Promise<void> {
  // La base peut être momentanément indisponible (démarrage MySQL local, réveil
  // d'une base managée). On démarre quand même le serveur : /api/v1/health
  // expose l'état réel (« degraded »). Sans cela, le backend quittait et Vite
  // affichait des erreurs de proxy pour toutes les routes /api.
  try {
    await pool.query('SELECT 1');
  } catch (err) {
    logger.warn('server.database-unavailable', {
      message: err instanceof Error ? err.message : String(err),
      hint: 'Le serveur démarre en mode dégradé ; les routes API répondront 503 jusqu\'à la reconnexion.',
    });
  }

  const app = createApp();
  const server = app.listen(env.PORT, () => {
    logger.info('server.started', { port: env.PORT, env: env.NODE_ENV });
  });

  const shutdown = async (signal: string): Promise<void> => {
    logger.info('server.stopping', { signal });
    server.close(async () => {
      await pool.end();
      process.exit(0);
    });
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch((err) => {
  logger.error('server.startup-failed', { message: err instanceof Error ? err.message : String(err) });
  process.exit(1);
});
