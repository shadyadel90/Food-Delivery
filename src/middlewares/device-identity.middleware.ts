import { randomUUID } from 'crypto';
import { NextFunction, Request, Response } from 'express';
import { env } from '../config';

export const DEVICE_ID_COOKIE_NAME = 'fd_did';

const ONE_YEAR_IN_MS = 365 * 24 * 60 * 60 * 1000;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const deviceIdentityMiddleware = (req: Request, res: Response, next: NextFunction): void => {
  const verifiedDeviceId = readValidSignedDeviceId(req);

  if (verifiedDeviceId) {
    res.locals.verifiedDeviceId = verifiedDeviceId;
    next();
    return;
  }

  res.cookie(DEVICE_ID_COOKIE_NAME, randomUUID(), {
    signed: true,
    httpOnly: true,
    sameSite: 'lax',
    secure: env.isProduction,
    maxAge: ONE_YEAR_IN_MS,
    path: '/',
  });

  next();
};

export const readVerifiedDeviceId = (req: Request, res?: Response): string | undefined => {
  const fromLocals = res?.locals?.verifiedDeviceId;

  if (isValidUuid(fromLocals)) {
    return fromLocals;
  }

  return readValidSignedDeviceId(req);
};

function readValidSignedDeviceId(req: Request): string | undefined {
  const signedCookies = req.signedCookies as Record<string, unknown> | undefined;
  const candidate = signedCookies?.[DEVICE_ID_COOKIE_NAME];

  if (isValidUuid(candidate)) {
    return candidate;
  }

  return undefined;
}

function isValidUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_PATTERN.test(value);
}

