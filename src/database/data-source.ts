import path from 'path';
import { DataSource } from 'typeorm';
import { env } from '../config';

export const AppDataSource = new DataSource({
  type: 'postgres',
  host: env.database.host,
  port: env.database.port,
  username: env.database.username,
  password: env.database.password,
  database: env.database.name,
  logging: env.database.logging,
  synchronize: env.database.synchronize,
  entities: [path.join(__dirname, '..', 'models', '**', '*.entity.{ts,js}')],
  migrations: [path.join(__dirname, 'migrations', '**', '*.{ts,js}')],
  // TypeORM 1.x defaults to "all", which forbids any migration that sets its own
  // `transaction` flag (e.g. AddOrderPreparingStatus for ALTER TYPE ADD VALUE).
  // "each" honors per-migration overrides and keeps fresh databases installable.
  migrationsTransactionMode: 'each',
});
