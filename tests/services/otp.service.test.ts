import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { before, beforeEach, describe, it, mock } from 'node:test';
import { AppError, AUTH_ERRORS } from '../../src/errors';
import type { OtpService } from '../../src/services/otp.service';
import { OTP_DEV_BYPASS_CODE, OTP_MAX_ATTEMPTS } from '../../src/types/otp';
import { mockFn } from '../helpers/mock-fn';

const env = {
  isDevelopment: true,
  otpTestCodeEnabled: true,
  jwt: { accessSecret: 'test_access_secret_must_be_32_chars' },
};

const getLatestUnusedOtpByUserId = mockFn();
const findOtpById = mockFn();
const claimOtpAttempt = mockFn();
const markOtpAsUsed = mockFn();

mock.module('../../src/config/index.ts', {
  namedExports: { env },
});

mock.module('../../src/repositories/otp.repository.ts', {
  namedExports: {
    otpRepository: {
      getLatestUnusedOtpByUserId,
      findOtpById,
      claimOtpAttempt,
      markOtpAsUsed,
      invalidateUnusedOtpByUserId: mockFn(),
      insertOtp: mockFn(),
    },
  },
});

let service: OtpService;

before(async () => {
  const { OtpService } = await import('../../src/services/otp.service.ts');
  service = new OtpService();
});

const CORRECT_CODE = '654321';
const WRONG_CODE = '000000';

const newOtp = () => ({
  otpId: 11,
  userId: 9,
  codeHash: createHmac('sha256', env.jwt.accessSecret).update(CORRECT_CODE).digest('hex'),
  attemptCount: 0,
  expiresAt: new Date(Date.now() + 60_000),
  usedAt: null as Date | null,
});

const assertAppError = (statusCode: number, message: string) => (error: unknown) => {
  assert.ok(error instanceof AppError);
  assert.equal(error.statusCode, statusCode);
  assert.equal(error.message, message);
  return true;
};

const roundTrip = () => new Promise<void>((resolve) => setImmediate(resolve));

/**
 * Behaves like the table with one code in it: a read gives a copy that can be out of date by the
 * time it is used, and each conditional UPDATE checks and writes in one step.
 */
let row: ReturnType<typeof newOtp> | null;

const readRow = async () => {
  const copy = row && { ...row };
  await roundTrip();
  return copy;
};

const useFakeTable = () => {
  getLatestUnusedOtpByUserId.mock.mockImplementation(async () => {
    const found = await readRow();
    return found?.usedAt ? null : found;
  });
  findOtpById.mock.mockImplementation(readRow);
  claimOtpAttempt.mock.mockImplementation(async () => {
    await roundTrip();
    if (!row || row.usedAt || row.expiresAt <= new Date() || row.attemptCount >= OTP_MAX_ATTEMPTS) {
      return false;
    }
    row.attemptCount += 1;
    return true;
  });
  markOtpAsUsed.mock.mockImplementation(async () => {
    await roundTrip();
    if (!row || row.usedAt) {
      return false;
    }
    row.usedAt = new Date();
    return true;
  });
};

const resetMocks = () => {
  for (const fn of [getLatestUnusedOtpByUserId, findOtpById, claimOtpAttempt, markOtpAsUsed]) {
    fn.mock.resetCalls();
  }
  row = newOtp();
  useFakeTable();
};

describe('OtpService.verifyOtp with the test code', () => {
  beforeEach(() => {
    env.otpTestCodeEnabled = true;
    resetMocks();
  });

  it('accepts the test code when the setting is on', async () => {
    await service.verifyOtp(9, OTP_DEV_BYPASS_CODE);

    assert.deepEqual(markOtpAsUsed.mock.calls[0].arguments, [11]);
    assert.equal(claimOtpAttempt.mock.calls.length, 0);
  });

  it('accepts the test code when the setting is on and no OTP is stored', async () => {
    row = null;

    await service.verifyOtp(9, OTP_DEV_BYPASS_CODE);

    assert.equal(markOtpAsUsed.mock.calls.length, 0);
  });

  it('rejects the test code and counts an attempt when the setting is off, even in development', async () => {
    env.otpTestCodeEnabled = false;

    await assert.rejects(
      () => service.verifyOtp(9, OTP_DEV_BYPASS_CODE),
      assertAppError(400, AUTH_ERRORS.INCORRECT_CODE),
    );
    assert.equal(row?.attemptCount, 1);
    assert.equal(markOtpAsUsed.mock.calls.length, 0);
  });
});

describe('OtpService.verifyOtp', () => {
  beforeEach(() => {
    env.otpTestCodeEnabled = false;
    resetMocks();
  });

  it('accepts the right code and marks it as used', async () => {
    await service.verifyOtp(9, CORRECT_CODE);

    assert.ok(row?.usedAt);
  });

  it('asks for a new code when none is stored or it has expired', async () => {
    const newCodeNeeded = assertAppError(400, AUTH_ERRORS.REQUEST_NEW_CODE);

    row!.expiresAt = new Date(Date.now() - 1);
    await assert.rejects(() => service.verifyOtp(9, CORRECT_CODE), newCodeNeeded);

    row = null;
    await assert.rejects(() => service.verifyOtp(9, CORRECT_CODE), newCodeNeeded);
  });

  it('allows the right code as the fifth guess', async () => {
    row!.attemptCount = OTP_MAX_ATTEMPTS - 1;

    await service.verifyOtp(9, CORRECT_CODE);

    assert.ok(row?.usedAt);
  });

  it('answers 429 after five wrong guesses, even to the right code', async () => {
    for (let guess = 0; guess < OTP_MAX_ATTEMPTS; guess += 1) {
      await assert.rejects(
        () => service.verifyOtp(9, WRONG_CODE),
        assertAppError(400, AUTH_ERRORS.INCORRECT_CODE),
      );
    }

    await assert.rejects(
      () => service.verifyOtp(9, CORRECT_CODE),
      assertAppError(429, AUTH_ERRORS.REQUEST_NEW_CODE),
    );
  });

  it('answers 400, not 429, when the code was used while the guess was on its way', async () => {
    claimOtpAttempt.mock.mockImplementation(async () => {
      row!.attemptCount = OTP_MAX_ATTEMPTS;
      row!.usedAt = new Date();
      return false;
    });

    await assert.rejects(
      () => service.verifyOtp(9, CORRECT_CODE),
      assertAppError(400, AUTH_ERRORS.REQUEST_NEW_CODE),
    );
  });

  it('lets exactly one of six simultaneous requests with the same code pass', async () => {
    const results = await Promise.allSettled(
      Array.from({ length: 6 }, () => service.verifyOtp(9, CORRECT_CODE)),
    );

    const rejected = results.filter((result) => result.status === 'rejected');
    assert.equal(results.length - rejected.length, 1);
    for (const { reason } of rejected) {
      assert.ok(reason instanceof AppError);
      assert.equal(reason.message, AUTH_ERRORS.REQUEST_NEW_CODE);
    }
  });

  it('compares at most five of 100 simultaneous guesses, so a right one after them fails', async () => {
    const guesses = [...Array.from({ length: 99 }, () => WRONG_CODE), CORRECT_CODE];
    const results = await Promise.allSettled(guesses.map((code) => service.verifyOtp(9, code)));

    const compared = results.filter(
      (result) =>
        result.status === 'fulfilled' || result.reason.message === AUTH_ERRORS.INCORRECT_CODE,
    );
    assert.equal(compared.length, OTP_MAX_ATTEMPTS);
    assert.equal(results[99].status, 'rejected');
    assert.equal(row?.usedAt, null);
  });
});
