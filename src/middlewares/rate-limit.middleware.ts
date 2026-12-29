import { NextFunction, Request, RequestHandler, Response } from 'express';
import rateLimit from 'express-rate-limit';
import { env } from '../config';
import { HttpStatus } from '../enums';
import { fail } from '../shared/api-response';
import {
  GeneralRateLimitOverrides,
  RateLimitOverrides,
  RateLimitSettings,
  StrictAuthRateLimitOverrides,
} from '../types/rate-limit';
import {
  authAccountRateLimitKey,
  authDeviceRateLimitKey,
  generalRateLimitKey,
  networkIpRateLimitKey,
} from './rate-limit-key';

const TOO_MANY_REQUESTS_MESSAGE = 'Too many requests';

export const createGeneralRateLimiter = (overrides?: RateLimitOverrides): RequestHandler =>
  createLimiter(
    resolveSettings(env.rateLimit.general, overrides),
    generalRateLimitKey,
    skipsGeneralRateLimit,
  );

export const createGeneralRateLimiters = (
  overrides?: GeneralRateLimitOverrides,
): RequestHandler[] => [
  createGeneralRateLimiter(overrides?.device),
  createGeneralIpRateLimiter(overrides?.ip),
];

export const createAuthDeviceRateLimiter = (overrides?: RateLimitOverrides): RequestHandler =>
  createLimiter(resolveSettings(env.rateLimit.authDevice, overrides), authDeviceRateLimitKey);

export const createAuthAccountRateLimiter = (overrides?: RateLimitOverrides): RequestHandler =>
  createLimiter(
    resolveSettings(env.rateLimit.authAccount, overrides),
    (req) => authAccountRateLimitKey(req) ?? 'unkeyed',
    (req) => authAccountRateLimitKey(req) === undefined,
  );

export const createStrictAuthLimiters = (
  overrides?: StrictAuthRateLimitOverrides,
): RequestHandler[] => [
  createAuthDeviceRateLimiter(overrides?.device),
  createAuthAccountRateLimiter(overrides?.account),
  createAuthIpRateLimiter(overrides?.ip),
];

export const generalRateLimiters = createGeneralRateLimiters();
export const strictAuthLimiters = createStrictAuthLimiters();

function createGeneralIpRateLimiter(overrides?: RateLimitOverrides): RequestHandler {
  return createLimiter(
    resolveSettings(env.rateLimit.generalIp, overrides),
    networkIpRateLimitKey,
    skipsGeneralRateLimit,
  );
}

function createAuthIpRateLimiter(overrides?: RateLimitOverrides): RequestHandler {
  return createLimiter(resolveSettings(env.rateLimit.authIp, overrides), networkIpRateLimitKey);
}

function createLimiter(
  settings: RateLimitSettings,
  keyGenerator: (req: Request, res: Response) => string,
  skip?: (req: Request, res: Response) => boolean,
): RequestHandler {
  if (!settings.enabled) {
    return passThrough;
  }

  return rateLimit({
    windowMs: settings.windowMs,
    limit: settings.max,
    standardHeaders: true,
    legacyHeaders: false,
    statusCode: HttpStatus.TOO_MANY_REQUESTS,
    message: fail(TOO_MANY_REQUESTS_MESSAGE),
    keyGenerator: (req: Request, res: Response) => keyGenerator(req, res),
    skip: (req: Request, res: Response) => skip?.(req, res) ?? false,
  });
}

function resolveSettings(
  defaults: { windowMs: number; max: number },
  overrides?: RateLimitOverrides,
): RateLimitSettings {
  return {
    windowMs: overrides?.windowMs ?? defaults.windowMs,
    max: overrides?.max ?? defaults.max,
    enabled: overrides?.enabled ?? env.rateLimit.enabled,
  };
}

function skipsGeneralRateLimit(req: Request): boolean {
  const originalPath = req.originalUrl.split('?')[0] ?? '';

  return isUnmeteredPath(req.path) || isUnmeteredPath(stripApiPrefix(originalPath));
}

function stripApiPrefix(path: string): string {
  const prefix = env.apiPrefix;

  if (path === prefix) {
    return '/';
  }

  if (path.startsWith(`${prefix}/`)) {
    return path.slice(prefix.length);
  }

  return path;
}

function isUnmeteredPath(path: string): boolean {
  if (path === '/health' || path.startsWith('/health/')) {
    return true;
  }

  return (
    !env.isProduction &&
    (path === '/docs' || path.startsWith('/docs/') || path === '/docs.json')
  );
}

function passThrough(_req: Request, _res: Response, next: NextFunction): void {
  next();
}
