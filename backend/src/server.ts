import { createApp } from './app.js';
import { env } from './config/env.js';
import { pool } from './config/database.js';
import { logger } from './common/utils/logger.js';

async function main(): Promise<void> {
  // Contrôle de démarrage : échec si la base est injoignable (état explicite).
  await pool.query('SELECT 1');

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
