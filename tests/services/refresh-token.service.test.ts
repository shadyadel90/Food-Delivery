import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { before, beforeEach, describe, it, mock } from 'node:test';
import { AUTH_ERRORS } from '../../src/errors';
import type { RefreshTokenService } from '../../src/services/refresh-token.service';
import { mockFn } from '../helpers/mock-fn';

const hash = (token: string) => createHash('sha256').update(token).digest('hex');

// Stands in for the refresh_token table: the check and the change happen in one step,
// as they do in the repository's conditional UPDATE.
let rows: Array<{ userId: number; tokenHash: string; expiresAt: Date; revokedAt: Date | null }>;

const revokeValidRefreshToken = mockFn(async (tokenHash: string, userId?: number) => {
  const row = rows.find(
    (candidate) =>
      candidate.tokenHash === tokenHash &&
      candidate.revokedAt === null &&
      candidate.expiresAt > new Date() &&
      (userId === undefined || candidate.userId === userId),
  );

  if (!row) {
    return false;
  }

  row.revokedAt = new Date();
  return true;
});

mock.module('../../src/repositories/refresh-token.repository.ts', {
  namedExports: {
    refreshTokenRepository: {
      insertRefreshToken: mockFn(),
      revokeValidRefreshToken,
      revokeAllByUserId: mockFn(),
    },
  },
});

let service: RefreshTokenService;

before(async () => {
  const { RefreshTokenService } = await import('../../src/services/refresh-token.service.ts');
  service = new RefreshTokenService();
});

beforeEach(() => {
  revokeValidRefreshToken.mock.resetCalls();
  rows = [
    {
      userId: 9,
      tokenHash: hash('raw-token'),
      expiresAt: new Date(Date.now() + 60_000),
      revokedAt: null,
    },
  ];
});

const unauthenticated = { statusCode: 401, message: AUTH_ERRORS.UNAUTHENTICATED };

describe('RefreshTokenService.consumeRefreshToken', () => {
  it('revokes a valid token by its hash', async () => {
    await service.consumeRefreshToken('raw-token');

    assert.deepEqual(revokeValidRefreshToken.mock.calls[0].arguments, [hash('raw-token')]);
    assert.ok(rows[0].revokedAt);
  });

  it('lets exactly one of two simultaneous uses of the same token succeed', async () => {
    const results = await Promise.allSettled([
      service.consumeRefreshToken('raw-token'),
      service.consumeRefreshToken('raw-token'),
    ]);

    const rejected = results.filter((result) => result.status === 'rejected');
    assert.equal(rejected.length, 1);
    assert.equal(rejected[0].reason.statusCode, 401);
    assert.equal(rejected[0].reason.message, AUTH_ERRORS.UNAUTHENTICATED);
  });

  it('returns 401 when the token was already used', async () => {
    await service.consumeRefreshToken('raw-token');

    await assert.rejects(() => service.consumeRefreshToken('raw-token'), unauthenticated);
  });

  it('returns 401 when the token is unknown', async () => {
    await assert.rejects(() => service.consumeRefreshToken('other-token'), unauthenticated);
  });

  it('returns 401 when the token has expired', async () => {
    rows[0].expiresAt = new Date(Date.now() - 1);

    await assert.rejects(() => service.consumeRefreshToken('raw-token'), unauthenticated);
  });
});

describe('RefreshTokenService.revokePresentedToken', () => {
  it('revokes an active token that belongs to the user', async () => {
    await service.revokePresentedToken(9, 'raw-token');

    assert.deepEqual(revokeValidRefreshToken.mock.calls[0].arguments, [hash('raw-token'), 9]);
    assert.ok(rows[0].revokedAt);
  });

  it('does nothing when the token is already revoked', async () => {
    const revokedAt = new Date('2026-12-01');
    rows[0].revokedAt = revokedAt;

    await service.revokePresentedToken(9, 'raw-token');

    assert.equal(rows[0].revokedAt, revokedAt);
  });

  it('does nothing when the token is unknown', async () => {
    await service.revokePresentedToken(9, 'other-token');

    assert.equal(rows[0].revokedAt, null);
  });

  it('does nothing when the token belongs to another user', async () => {
    await service.revokePresentedToken(4, 'raw-token');

    assert.equal(rows[0].revokedAt, null);
  });
});
