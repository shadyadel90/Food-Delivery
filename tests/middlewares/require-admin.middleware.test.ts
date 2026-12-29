import assert from 'node:assert/strict';
import { before, beforeEach, describe, it, mock } from 'node:test';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { RoleName } from '../../src/enums';
import { AppError, AUTH_ERRORS } from '../../src/errors';
import { signAccessToken } from '../../src/shared/jwt';
import { mockFn } from '../helpers/mock-fn';

const getAdminByUserId = mockFn();

mock.module('../../src/services/admin-auth.service.ts', {
  namedExports: {
    adminAuthService: {
      getAdminByUserId,
    },
    isAdminJwtRole: (role: string) => role === RoleName.ADMIN || role === RoleName.SUPER_ADMIN,
  },
});

let requireAdminAuth: RequestHandler;

before(async () => {
  ({ requireAdminAuth } = await import('../../src/middlewares/require-admin.middleware.ts'));
});

const invoke = async (authorization?: string) => {
  const req = {
    header: (name: string) => (name.toLowerCase() === 'authorization' ? authorization : undefined),
  } as Request;
  let error: unknown;

  await new Promise<void>((resolve) => {
    requireAdminAuth(req, {} as Response, ((err?: unknown) => {
      error = err;
      resolve();
    }) as NextFunction);
  });

  return { req, error };
};

describe('requireAdminAuth', () => {
  beforeEach(() => {
    getAdminByUserId.mock.resetCalls();
    getAdminByUserId.mock.mockImplementation(async () => ({
      userId: 1,
      userType: { name: 'admin' },
    }));
  });

  it('sets userId when the token is an admin access token', async () => {
    const token = signAccessToken({ userId: 1, role: RoleName.ADMIN });
    const { req, error } = await invoke(`Bearer ${token}`);

    assert.equal(error, undefined);
    assert.equal(req.userId, 1);
    assert.deepEqual(getAdminByUserId.mock.calls[0].arguments, [1]);
  });

  it('accepts a super_admin access token', async () => {
    const token = signAccessToken({ userId: 2, role: RoleName.SUPER_ADMIN });
    const { req, error } = await invoke(`Bearer ${token}`);

    assert.equal(error, undefined);
    assert.equal(req.userId, 2);
  });

  it('returns 401 when the Authorization header is missing', async () => {
    const { req, error } = await invoke();

    assert.ok(error instanceof AppError);
    assert.equal(error.statusCode, 401);
    assert.equal(error.message, AUTH_ERRORS.UNAUTHENTICATED);
    assert.equal(req.userId, undefined);
    assert.equal(getAdminByUserId.mock.calls.length, 0);
  });

  it('returns 401 when the token belongs to a customer', async () => {
    const token = signAccessToken({ userId: 9, role: RoleName.CUSTOMER });
    const { error } = await invoke(`Bearer ${token}`);

    assert.ok(error instanceof AppError);
    assert.equal(error.statusCode, 401);
    assert.equal(error.message, AUTH_ERRORS.UNAUTHENTICATED);
    assert.equal(getAdminByUserId.mock.calls.length, 0);
  });

  it('forwards the 401 when the user is no longer an admin', async () => {
    getAdminByUserId.mock.mockImplementation(async () => {
      throw AppError.unauthorized(AUTH_ERRORS.INVALID_CREDENTIALS);
    });
    const token = signAccessToken({ userId: 1, role: RoleName.ADMIN });
    const { req, error } = await invoke(`Bearer ${token}`);

    assert.ok(error instanceof AppError);
    assert.equal(error.statusCode, 401);
    assert.equal(error.message, AUTH_ERRORS.INVALID_CREDENTIALS);
    assert.equal(req.userId, undefined);
  });
});
