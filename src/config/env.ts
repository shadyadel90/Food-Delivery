import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config({ quiet: true });

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  HOST: z.string().default('0.0.0.0'),
  PORT: z.coerce.number().int().min(0).max(65535).default(3000),
  API_PREFIX: z.string().regex(/^\/[a-zA-Z0-9/_-]*$/).default('/api/v1'),

  DATABASE_HOST: z.string(),
  DATABASE_PORT: z.coerce.number().int().min(0).max(65535).default(5432),
  DATABASE_USER: z.string(),
  DATABASE_PASSWORD: z.string(),
  DATABASE_NAME: z.string(),
  DATABASE_LOGGING: z.stringbool().default(false),
  DATABASE_SYNC: z.stringbool().default(false),

  JWT_ACCESS_SECRET: z.string().min(32),
  JWT_REFRESH_SECRET: z.string().min(32),
  JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
  JWT_REFRESH_EXPIRES_IN: z.string().default('7d'),

  CORS_ORIGIN: z.string().default('*'),

  SEED_PASSWORD: z.string().optional(),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const details = parsed.error.issues
    .map((issue) => `  - ${issue.path.join('.') || 'env'}: ${issue.message}`)
    .join('\n');
  console.error(`Invalid environment variables:\n${details}`);
  process.exit(1);
}

const value = parsed.data;

export const env = {
  nodeEnv: value.NODE_ENV,
  isProduction: value.NODE_ENV === 'production',
  isDevelopment: value.NODE_ENV === 'development',
  host: value.HOST,
  port: value.PORT,
  apiPrefix: value.API_PREFIX,
  database: {
    host: value.DATABASE_HOST,
    port: value.DATABASE_PORT,
    username: value.DATABASE_USER,
    password: value.DATABASE_PASSWORD,
    name: value.DATABASE_NAME,
    logging: value.DATABASE_LOGGING,
    synchronize: value.DATABASE_SYNC,
  },
  jwt: {
    accessSecret: value.JWT_ACCESS_SECRET,
    accessExpiresIn: value.JWT_ACCESS_EXPIRES_IN,
    refreshSecret: value.JWT_REFRESH_SECRET,
    refreshExpiresIn: value.JWT_REFRESH_EXPIRES_IN,
  },
  corsOrigin: value.CORS_ORIGIN,
  seedPassword: value.SEED_PASSWORD,
} as const;
