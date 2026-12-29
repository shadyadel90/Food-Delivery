import { createHmac } from 'crypto';
import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config({ quiet: true });

const FIFTEEN_MINUTES_IN_MS = 15 * 60 * 1000;
const MAX_TRUSTED_PROXY_HOPS = 32;

const positiveInt = (fallback: number) => z.coerce.number().int().positive().default(fallback);

const trustProxySchema = z
  .string()
  .trim()
  .default('false')
  .superRefine((value, ctx) => {
    if (value === 'false' || isTrustProxyHopCount(value)) {
      return;
    }

    ctx.addIssue({
      code: 'custom',
      message: 'Use false or a hop count from 1 to 32. true is not allowed.',
    });
  })
  .transform((value): false | number => (value === 'false' ? false : Number(value)));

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
  DEVICE_ID_SECRET: z.string().min(32).optional(),
  JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
  JWT_REFRESH_EXPIRES_IN: z.string().default('7d'),

  CORS_ORIGIN: z.string().default('*'),

  SEED_PASSWORD: z.string().optional(),
  OTP_TEST_CODE_ENABLED: z.stringbool().default(false),

  TRUST_PROXY: trustProxySchema,
  RATE_LIMIT_GENERAL_WINDOW_MS: positiveInt(FIFTEEN_MINUTES_IN_MS),
  RATE_LIMIT_GENERAL_MAX: positiveInt(300),
  RATE_LIMIT_GENERAL_IP_WINDOW_MS: positiveInt(FIFTEEN_MINUTES_IN_MS),
  RATE_LIMIT_GENERAL_IP_MAX: positiveInt(1500),
  RATE_LIMIT_AUTH_DEVICE_WINDOW_MS: positiveInt(FIFTEEN_MINUTES_IN_MS),
  RATE_LIMIT_AUTH_DEVICE_MAX: positiveInt(20),
  RATE_LIMIT_AUTH_ACCOUNT_WINDOW_MS: positiveInt(FIFTEEN_MINUTES_IN_MS),
  RATE_LIMIT_AUTH_ACCOUNT_MAX: positiveInt(8),
  RATE_LIMIT_AUTH_IP_WINDOW_MS: positiveInt(FIFTEEN_MINUTES_IN_MS),
  RATE_LIMIT_AUTH_IP_MAX: positiveInt(200),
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
  otpTestCodeEnabled: value.OTP_TEST_CODE_ENABLED && value.NODE_ENV !== 'production',
  trustProxy: value.TRUST_PROXY,
  deviceIdSecret:
    value.DEVICE_ID_SECRET ??
    createHmac('sha256', value.JWT_REFRESH_SECRET).update('device-id-cookie').digest('hex'),
  rateLimit: {
    enabled: value.NODE_ENV !== 'test',
    general: {
      windowMs: value.RATE_LIMIT_GENERAL_WINDOW_MS,
      max: value.RATE_LIMIT_GENERAL_MAX,
    },
    generalIp: {
      windowMs: value.RATE_LIMIT_GENERAL_IP_WINDOW_MS,
      max: value.RATE_LIMIT_GENERAL_IP_MAX,
    },
    authDevice: {
      windowMs: value.RATE_LIMIT_AUTH_DEVICE_WINDOW_MS,
      max: value.RATE_LIMIT_AUTH_DEVICE_MAX,
    },
    authAccount: {
      windowMs: value.RATE_LIMIT_AUTH_ACCOUNT_WINDOW_MS,
      max: value.RATE_LIMIT_AUTH_ACCOUNT_MAX,
    },
    authIp: {
      windowMs: value.RATE_LIMIT_AUTH_IP_WINDOW_MS,
      max: value.RATE_LIMIT_AUTH_IP_MAX,
    },
  },
} as const;

function isTrustProxyHopCount(value: string): boolean {
  if (!/^[1-9]\d*$/.test(value)) {
    return false;
  }

  return Number(value) <= MAX_TRUSTED_PROXY_HOPS;
}
