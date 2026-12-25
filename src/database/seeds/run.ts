import 'reflect-metadata';
import { initializeDatabase, AppDataSource } from '../index';
import { seedRestaurantCatalog } from './restaurant.seed';
import { logger } from '../../shared';

async function run(): Promise<void> {
  await initializeDatabase();
  await seedRestaurantCatalog();
}

run()
  .catch((error: unknown) => {
    const message = error instanceof Error ? error.stack ?? error.message : String(error);
    logger.error(`Seed failed: ${message}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (AppDataSource.isInitialized) {
      await AppDataSource.destroy();
    }
  });
