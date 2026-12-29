import { Request, Response } from 'express';
import { hashRefreshToken, parseBearerToken, parseUserIdFromSub, verifyAccessToken } from '../shared/jwt';
import { readClientIp } from './client-ip';
import { buildDeviceFingerprint } from './device-fingerprint';
import { readVerifiedDeviceId } from './device-identity.middleware';

const PHONE_NUMBER_MAX_LENGTH = 30;
const REFRESH_TOKEN_MAX_LENGTH = 4096;

function deviceRateLimitKey(req: Request, res?: Response): string {
  const verifiedDeviceId = readVerifiedDeviceId(req, res);

  if (verifiedDeviceId) {
    return `device:${verifiedDeviceId}`;
  }

  return buildDeviceFingerprint(req);
}

export const generalRateLimitKey = (req: Request, res?: Response): string => {
  const userId = readAccessUserId(req);

  if (userId !== undefined) {
    return `user:${userId}`;
  }

  return deviceRateLimitKey(req, res);
};

export const authDeviceRateLimitKey = (req: Request, res?: Response): string =>
  deviceRateLimitKey(req, res);

export const networkIpRateLimitKey = (req: Request): string => `ip:${readClientIp(req)}`;

export const authAccountRateLimitKey = (req: Request): string | undefined => {
  const account = readAccountIdentifier(req.body);

  if (!account) {
    return undefined;
  }

  return `${account}|ip:${readClientIp(req)}`;
};

function readAccessUserId(req: Request): number | undefined {
  const token = parseBearerToken(req.header('authorization'));

  if (!token) {
    return undefined;
  }

  try {
    return parseUserIdFromSub(verifyAccessToken(token).sub);
  } catch {
    return undefined;
  }
}

function readAccountIdentifier(body: unknown): string | undefined {
  if (!isRecord(body)) {
    return undefined;
  }

  const phoneNumber = readPhoneNumber(body);

  if (phoneNumber) {
    return `phone:${phoneNumber}`;
  }

  const customerId = readCustomerId(body.customerId);

  if (customerId !== undefined) {
    return `customer:${customerId}`;
  }

  const refreshTokenHash = readRefreshTokenHash(body.refreshToken);

  if (refreshTokenHash) {
    return `refresh:${refreshTokenHash}`;
  }

  return undefined;
}

function readPhoneNumber(body: Record<string, unknown>): string | undefined {
  const direct = readBoundedPhone(body.phoneNumber);

  if (direct) {
    return direct;
  }

  if (!isRecord(body.owner)) {
    return undefined;
  }

  return readBoundedPhone(body.owner.phoneNumber);
}

function readBoundedPhone(value: unknown): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }

  const phoneNumber = value.trim();

  if (phoneNumber.length === 0 || phoneNumber.length > PHONE_NUMBER_MAX_LENGTH) {
    return undefined;
  }

  return phoneNumber;
}

function readCustomerId(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isInteger(value) && value >= 1) {
    return value;
  }

  if (typeof value === 'string' && /^[1-9]\d*$/.test(value)) {
    return Number(value);
  }

  return undefined;
}

function readRefreshTokenHash(value: unknown): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }

  const refreshToken = value.trim();

  if (refreshToken.length === 0 || refreshToken.length > REFRESH_TOKEN_MAX_LENGTH) {
    return undefined;
  }

  return hashRefreshToken(refreshToken);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
