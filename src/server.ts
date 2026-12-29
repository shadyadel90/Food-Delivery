import 'reflect-metadata';
import './docs/extend-zod';
import { env } from './config/env';
import { createApp } from './app';
import { initializeDatabase } from './database';
import { logger } from './shared/logger';

async function bootstrap(): Promise<void> {
  await initializeDatabase();

  const app = createApp();

  app.listen(env.port, env.host, () => {
    logger.info(`Server listening on ${env.host}:${env.port} (${env.nodeEnv})`);
    logger.info(`Health: http://localhost:${env.port}${env.apiPrefix}/health`);
    if (!env.isProduction) {
      logger.info(`Swagger: http://localhost:${env.port}${env.apiPrefix}/docs`);
    }
  });
}

bootstrap().catch((error: unknown) => {
  const message = error instanceof Error ? error.stack ?? error.message : String(error);
  logger.error('Failed to start server:', message);
  process.exit(1);
});
