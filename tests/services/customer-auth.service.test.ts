import assert from 'node:assert/strict';
import { before, beforeEach, describe, it, mock } from 'node:test';
import { RoleName, UserTypeName } from '../../src/enums';
import { AppError, AUTH_ERRORS, CUSTOMER_ERRORS } from '../../src/errors';
import type { CustomerAuthService } from '../../src/services/customer/customer-auth.service';
import { mockFn } from '../helpers/mock-fn';

const checkPhoneAndEmailAreAvailable = mockFn();
const createUserWithTypeCustomer = mockFn();
const getUserByPhone = mockFn();
const findUserByPhone = mockFn();
const replacePassword = mockFn();
const markPhoneVerified = mockFn();
const getCustomerById = mockFn();
const createCustomer = mockFn();
const getActiveCustomer = mockFn();
const activateAccount = mockFn();
const createOtp = mockFn();
const verifyOtp = mockFn();
const createCartForCustomer = mockFn();
const insertRefreshToken = mockFn();
const consumeRefreshToken = mockFn();
const revokePresentedToken = mockFn();
const revokeAllForUser = mockFn();
const runInTransaction = mockFn();
const comparePassword = mockFn();
const signAccessToken = mockFn();
const signRefreshToken = mockFn();
const getAccessExpiresInSeconds = mockFn();
const verifyRefreshToken = mockFn();
const parseUserIdFromSub = mockFn();
const logInfo = mockFn();
const env = { isDevelopment: false, otpTestCodeEnabled: false };

mock.module('../../src/config/index.ts', {
  namedExports: { env },
});

mock.module('../../src/services/user.service.ts', {
  namedExports: {
    userService: {
      checkPhoneAndEmailAreAvailable,
      createUserWithTypeCustomer,
      getUserByPhone,
      findUserByPhone,
      replacePassword,
      markPhoneVerified,
    },
  },
});

mock.module('../../src/services/customer/customer.service.ts', {
  namedExports: {
    customerService: {
      getCustomerById,
      createCustomer,
      getActiveCustomer,
      activateAccount,
    },
  },
});

mock.module('../../src/services/cart.service.ts', {
  namedExports: {
    cartService: {
      createCartForCustomer,
    },
  },
});

mock.module('../../src/services/otp.service.ts', {
  namedExports: {
    otpService: {
      createOtp,
      verifyOtp,
    },
  },
});

mock.module('../../src/services/refresh-token.service.ts', {
  namedExports: {
    refreshTokenService: {
      insertRefreshToken,
      consumeRefreshToken,
      revokePresentedToken,
      revokeAllForUser,
    },
  },
});

mock.module('../../src/repositories/customer-auth.repository.ts', {
  namedExports: {
    customerAuthRepository: {
      runInTransaction,
    },
  },
});

mock.module('../../src/shared/jwt.ts', {
  namedExports: {
    signAccessToken,
    signRefreshToken,
    getAccessExpiresInSeconds,
    verifyRefreshToken,
    parseUserIdFromSub,
  },
});

mock.module('../../src/shared/index.ts', {
  namedExports: {
    comparePassword,
    logger: { info: logInfo },
  },
});

let service: CustomerAuthService;

before(async () => {
  const { CustomerAuthService } = await import('../../src/services/customer/customer-auth.service.ts');
  service = new CustomerAuthService();
});

const customer = {
  customerId: 4,
  userId: 9,
  isActive: true,
  user: {
    userId: 9,
    phone: '+970599000001',
    phoneVerified: false,
    password: 'hashed',
    userType: { name: UserTypeName.CUSTOMER },
  },
};

const session = {
  accessToken: 'access-token',
  refreshToken: 'refresh-token',
  tokenType: 'Bearer',
  expiresIn: 900,
  customerId: 4,
};

const assertAppError = (statusCode: number, message: string) => (error: unknown) => {
  assert.ok(error instanceof AppError);
  assert.equal(error.statusCode, statusCode);
  assert.equal(error.message, message);
  return true;
};

describe('CustomerAuthService', () => {
  beforeEach(() => {
    for (const fn of [
      checkPhoneAndEmailAreAvailable,
      createUserWithTypeCustomer,
      getUserByPhone,
      findUserByPhone,
      replacePassword,
      markPhoneVerified,
      getCustomerById,
      createCustomer,
      getActiveCustomer,
      activateAccount,
      createOtp,
      verifyOtp,
      insertRefreshToken,
      consumeRefreshToken,
      revokePresentedToken,
      revokeAllForUser,
      createCartForCustomer,
      runInTransaction,
      comparePassword,
      signAccessToken,
      signRefreshToken,
      getAccessExpiresInSeconds,
      verifyRefreshToken,
      parseUserIdFromSub,
      logInfo,
    ]) {
      fn.mock.resetCalls();
    }

    env.isDevelopment = false;
    env.otpTestCodeEnabled = false;
    signAccessToken.mock.mockImplementation(() => 'access-token');
    signRefreshToken.mock.mockImplementation(() => 'refresh-token');
    getAccessExpiresInSeconds.mock.mockImplementation(() => 900);
    insertRefreshToken.mock.mockImplementation(async () => undefined);
  });

  describe('OTP log line', () => {
    const resendAndReadLog = async () => {
      getCustomerById.mock.mockImplementation(async () => customer);
      createOtp.mock.mockImplementation(async () => ({ code: '654321' }));
      await service.resendOtp({ customerId: 4 });

      return logInfo.mock.calls.map((call) => call.arguments[0]);
    };

    it('prints only the real code in development when the test code is off', async () => {
      env.isDevelopment = true;

      assert.deepEqual(await resendAndReadLog(), ['OTP for +970599000001: 654321']);
    });

    it('mentions the test code in development when the setting is on', async () => {
      env.isDevelopment = true;
      env.otpTestCodeEnabled = true;

      assert.deepEqual(await resendAndReadLog(), [
        'OTP for +970599000001: 654321 (test code: 123456)',
      ]);
    });

    it('prints no code outside development', async () => {
      assert.deepEqual(await resendAndReadLog(), []);
    });
  });

  describe('registerCustomer', () => {
    it('creates the user, customer, and OTP in one transaction', async () => {
      checkPhoneAndEmailAreAvailable.mock.mockImplementation(async () => undefined);
      runInTransaction.mock.mockImplementation(async (work: (manager: object) => Promise<unknown>) =>
        work({}),
      );
      createUserWithTypeCustomer.mock.mockImplementation(async () => ({ userId: 9 }));
      createCustomer.mock.mockImplementation(async () => ({ customerId: 4 }));
      createOtp.mock.mockImplementation(async () => ({ code: '123456' }));

      const input = {
        fullName: 'Ada',
        phoneNumber: '+970599000001',
        password: 'password1',
        email: 'ada@food.local',
      };

      assert.deepEqual(await service.registerCustomer(input), { customerId: 4 });
      assert.equal(checkPhoneAndEmailAreAvailable.mock.calls.length, 1);
      assert.equal(runInTransaction.mock.calls.length, 1);
      assert.deepEqual(createUserWithTypeCustomer.mock.calls[0].arguments[0], input);
      assert.equal(createCustomer.mock.calls[0].arguments[0], 9);
      assert.equal(createOtp.mock.calls[0].arguments[0], 9);
    });
  });

  describe('verifyPhone', () => {
    it('marks the phone verified, creates a cart, and issues a session', async () => {
      getCustomerById.mock.mockImplementation(async () => customer);
      verifyOtp.mock.mockImplementation(async () => undefined);
      markPhoneVerified.mock.mockImplementation(async () => undefined);
      createCartForCustomer.mock.mockImplementation(async () => ({ cartId: 1, customerId: 4 }));

      assert.deepEqual(await service.verifyPhone({ customerId: 4, otp: '123456' }), session);
      assert.deepEqual(verifyOtp.mock.calls[0].arguments, [9, '123456']);
      assert.deepEqual(markPhoneVerified.mock.calls[0].arguments, [9]);
      assert.deepEqual(createCartForCustomer.mock.calls[0].arguments, [4]);
      assert.deepEqual(signAccessToken.mock.calls[0].arguments[0], {
        userId: 9,
        role: RoleName.CUSTOMER,
      });
    });

    it('returns 409 when the phone is already verified', async () => {
      getCustomerById.mock.mockImplementation(async () => ({
        ...customer,
        user: { ...customer.user, phoneVerified: true },
      }));

      await assert.rejects(
        () => service.verifyPhone({ customerId: 4, otp: '123456' }),
        assertAppError(409, AUTH_ERRORS.PHONE_ALREADY_VERIFIED),
      );
      assert.equal(verifyOtp.mock.calls.length, 0);
      assert.equal(createCartForCustomer.mock.calls.length, 0);
    });
  });

  describe('resendOtp', () => {
    it('stores a new OTP for an unverified customer', async () => {
      getCustomerById.mock.mockImplementation(async () => customer);
      createOtp.mock.mockImplementation(async () => ({ code: '654321' }));

      assert.deepEqual(await service.resendOtp({ customerId: 4 }), { customerId: 4 });
      assert.deepEqual(createOtp.mock.calls[0].arguments, [9]);
    });

    it('returns 409 when the phone is already verified', async () => {
      getCustomerById.mock.mockImplementation(async () => ({
        ...customer,
        user: { ...customer.user, phoneVerified: true },
      }));

      await assert.rejects(
        () => service.resendOtp({ customerId: 4 }),
        assertAppError(409, AUTH_ERRORS.PHONE_ALREADY_VERIFIED),
      );
      assert.equal(createOtp.mock.calls.length, 0);
    });
  });

  describe('forgotPassword', () => {
    const eligibleUser = {
      ...customer.user,
      phoneVerified: true,
      customer: { customerId: 4, userId: 9, isActive: true },
    };

    it('stores a reset code for an active verified customer', async () => {
      findUserByPhone.mock.mockImplementation(async () => eligibleUser);
      createOtp.mock.mockImplementation(async () => ({ code: '123456' }));

      assert.equal(await service.forgotPassword({ phoneNumber: '+970599000001' }), undefined);
      assert.deepEqual(createOtp.mock.calls[0].arguments, [9]);
    });

    it('returns success without storing a code when the phone cannot reset', async () => {
      const ineligibleUsers = [
        null,
        { ...eligibleUser, phoneVerified: false },
        { ...eligibleUser, customer: { ...eligibleUser.customer, isActive: false } },
        { ...eligibleUser, customer: null, userType: { name: UserTypeName.RESTAURANT_USER } },
      ];

      for (const user of ineligibleUsers) {
        findUserByPhone.mock.resetCalls();
        createOtp.mock.resetCalls();
        findUserByPhone.mock.mockImplementation(async () => user);

        assert.equal(await service.forgotPassword({ phoneNumber: '+970599000001' }), undefined);
        assert.equal(createOtp.mock.calls.length, 0);
      }
    });
  });

  describe('resetPassword', () => {
    const eligibleUser = {
      ...customer.user,
      phoneVerified: true,
      customer: { customerId: 4, userId: 9, isActive: true },
    };

    it('replaces the password and revokes every refresh token', async () => {
      findUserByPhone.mock.mockImplementation(async () => eligibleUser);
      verifyOtp.mock.mockImplementation(async () => undefined);
      runInTransaction.mock.mockImplementation(async (work: (manager: object) => Promise<unknown>) =>
        work({}),
      );
      replacePassword.mock.mockImplementation(async () => undefined);
      revokeAllForUser.mock.mockImplementation(async () => undefined);

      assert.equal(
        await service.resetPassword({
          phoneNumber: '+970599000001',
          otp: '123456',
          password: 'password1',
        }),
        undefined,
      );
      assert.deepEqual(verifyOtp.mock.calls[0].arguments, [9, '123456']);
      assert.deepEqual(replacePassword.mock.calls[0].arguments[0], 9);
      assert.deepEqual(replacePassword.mock.calls[0].arguments[1], 'password1');
      assert.deepEqual(revokeAllForUser.mock.calls[0].arguments[0], 9);
      assert.equal(signAccessToken.mock.calls.length, 0);
    });

    it('returns the same incorrect-code error when the phone cannot reset', async () => {
      findUserByPhone.mock.mockImplementation(async () => null);

      await assert.rejects(
        () =>
          service.resetPassword({
            phoneNumber: '+970599000000',
            otp: '123456',
            password: 'password1',
          }),
        assertAppError(400, AUTH_ERRORS.INCORRECT_CODE),
      );
      assert.equal(verifyOtp.mock.calls.length, 0);
      assert.equal(replacePassword.mock.calls.length, 0);
    });

    it('does not change the password when the code is rejected', async () => {
      findUserByPhone.mock.mockImplementation(async () => eligibleUser);
      verifyOtp.mock.mockImplementation(async () => {
        throw AppError.badRequest(AUTH_ERRORS.INCORRECT_CODE);
      });

      await assert.rejects(
        () =>
          service.resetPassword({
            phoneNumber: '+970599000001',
            otp: '000000',
            password: 'password1',
          }),
        assertAppError(400, AUTH_ERRORS.INCORRECT_CODE),
      );
      assert.equal(runInTransaction.mock.calls.length, 0);
      assert.equal(replacePassword.mock.calls.length, 0);
    });
  });

  describe('login', () => {
    it('issues a session for an active verified customer', async () => {
      getUserByPhone.mock.mockImplementation(async () => ({
        ...customer.user,
        phoneVerified: true,
        customer: { customerId: 4, userId: 9, isActive: true },
      }));
      comparePassword.mock.mockImplementation(async () => true);

      assert.deepEqual(
        await service.login({ phoneNumber: '+970599000001', password: 'password1' }),
        session,
      );
    });

    it('returns 401 when the password does not match', async () => {
      getUserByPhone.mock.mockImplementation(async () => ({
        ...customer.user,
        phoneVerified: true,
        customer: { customerId: 4, userId: 9, isActive: true },
      }));
      comparePassword.mock.mockImplementation(async () => false);

      await assert.rejects(
        () => service.login({ phoneNumber: '+970599000001', password: 'wrong' }),
        assertAppError(401, AUTH_ERRORS.INVALID_CREDENTIALS),
      );
    });

    it('returns 403 when the phone is not verified', async () => {
      getUserByPhone.mock.mockImplementation(async () => ({
        ...customer.user,
        phoneVerified: false,
        customer: { customerId: 4, userId: 9, isActive: true },
      }));
      comparePassword.mock.mockImplementation(async () => true);

      await assert.rejects(
        () => service.login({ phoneNumber: '+970599000001', password: 'password1' }),
        assertAppError(403, AUTH_ERRORS.PHONE_NOT_VERIFIED),
      );
    });

    it('returns 403 when the account is deactivated', async () => {
      getUserByPhone.mock.mockImplementation(async () => ({
        ...customer.user,
        phoneVerified: true,
        customer: { customerId: 4, userId: 9, isActive: false },
      }));
      comparePassword.mock.mockImplementation(async () => true);

      await assert.rejects(
        () => service.login({ phoneNumber: '+970599000001', password: 'password1' }),
        assertAppError(403, CUSTOMER_ERRORS.ACCOUNT_DEACTIVATED),
      );
    });
  });

  describe('sendLoginOtp', () => {
    const eligibleUser = {
      ...customer.user,
      phoneVerified: true,
      customer: { customerId: 4, userId: 9, isActive: true },
    };

    it('stores a login code for an active verified customer', async () => {
      findUserByPhone.mock.mockImplementation(async () => eligibleUser);
      createOtp.mock.mockImplementation(async () => ({ code: '123456' }));

      assert.equal(await service.sendLoginOtp({ phoneNumber: '+970599000001' }), undefined);
      assert.deepEqual(createOtp.mock.calls[0].arguments, [9]);
    });

    it('returns success without storing a code when the phone cannot log in', async () => {
      const ineligibleUsers = [
        null,
        { ...eligibleUser, phoneVerified: false },
        { ...eligibleUser, customer: { ...eligibleUser.customer, isActive: false } },
        { ...eligibleUser, customer: null, userType: { name: UserTypeName.RESTAURANT_USER } },
      ];

      for (const user of ineligibleUsers) {
        findUserByPhone.mock.resetCalls();
        createOtp.mock.resetCalls();
        findUserByPhone.mock.mockImplementation(async () => user);

        assert.equal(await service.sendLoginOtp({ phoneNumber: '+970599000001' }), undefined);
        assert.equal(createOtp.mock.calls.length, 0);
      }
    });
  });

  describe('loginWithOtp', () => {
    const eligibleUser = {
      ...customer.user,
      phoneVerified: true,
      customer: { customerId: 4, userId: 9, isActive: true },
    };

    it('issues a session when the login code is accepted', async () => {
      findUserByPhone.mock.mockImplementation(async () => eligibleUser);
      verifyOtp.mock.mockImplementation(async () => undefined);

      assert.deepEqual(
        await service.loginWithOtp({ phoneNumber: '+970599000001', otp: '123456' }),
        session,
      );
      assert.deepEqual(verifyOtp.mock.calls[0].arguments, [9, '123456']);
      assert.deepEqual(signAccessToken.mock.calls[0].arguments[0], {
        userId: 9,
        role: RoleName.CUSTOMER,
      });
      assert.deepEqual(insertRefreshToken.mock.calls[0].arguments, [9, 'refresh-token']);
    });

    it('returns the same incorrect-code error when the phone cannot log in', async () => {
      const ineligibleUsers = [
        null,
        { ...eligibleUser, phoneVerified: false },
        { ...eligibleUser, customer: { ...eligibleUser.customer, isActive: false } },
        { ...eligibleUser, customer: null, userType: { name: UserTypeName.RESTAURANT_USER } },
      ];

      for (const user of ineligibleUsers) {
        verifyOtp.mock.resetCalls();
        signAccessToken.mock.resetCalls();
        findUserByPhone.mock.mockImplementation(async () => user);

        await assert.rejects(
          () => service.loginWithOtp({ phoneNumber: '+970599000001', otp: '123456' }),
          assertAppError(400, AUTH_ERRORS.INCORRECT_CODE),
        );
        assert.equal(verifyOtp.mock.calls.length, 0);
        assert.equal(signAccessToken.mock.calls.length, 0);
      }
    });

    it('does not issue a session when the code is rejected', async () => {
      findUserByPhone.mock.mockImplementation(async () => eligibleUser);
      verifyOtp.mock.mockImplementation(async () => {
        throw AppError.badRequest(AUTH_ERRORS.INCORRECT_CODE);
      });

      await assert.rejects(
        () => service.loginWithOtp({ phoneNumber: '+970599000001', otp: '000000' }),
        assertAppError(400, AUTH_ERRORS.INCORRECT_CODE),
      );
      assert.equal(signAccessToken.mock.calls.length, 0);
      assert.equal(insertRefreshToken.mock.calls.length, 0);
    });
  });

  describe('activateAccount', () => {
    const verifiedUser = (isActive: boolean) => ({
      ...customer.user,
      phoneVerified: true,
      customer: { customerId: 4, userId: 9, isActive },
    });

    it('returns 401 when the password does not match', async () => {
      getUserByPhone.mock.mockImplementation(async () => verifiedUser(false));
      comparePassword.mock.mockImplementation(async () => false);

      await assert.rejects(
        () => service.activateAccount({ phoneNumber: '+970599000001', password: 'wrong' }),
        assertAppError(401, AUTH_ERRORS.INVALID_CREDENTIALS),
      );
      assert.equal(activateAccount.mock.calls.length, 0);
    });

    it('returns 403 when the phone is not verified', async () => {
      getUserByPhone.mock.mockImplementation(async () => ({
        ...customer.user,
        phoneVerified: false,
        customer: { customerId: 4, userId: 9, isActive: false },
      }));
      comparePassword.mock.mockImplementation(async () => true);

      await assert.rejects(
        () => service.activateAccount({ phoneNumber: '+970599000001', password: 'password1' }),
        assertAppError(403, AUTH_ERRORS.PHONE_NOT_VERIFIED),
      );
      assert.equal(activateAccount.mock.calls.length, 0);
    });

    it('returns the active account without writing when it is already active', async () => {
      getUserByPhone.mock.mockImplementation(async () => verifiedUser(true));
      comparePassword.mock.mockImplementation(async () => true);

      assert.deepEqual(
        await service.activateAccount({ phoneNumber: '+970599000001', password: 'password1' }),
        { customerId: 4, isActive: true },
      );
      assert.equal(activateAccount.mock.calls.length, 0);
      assert.equal(signAccessToken.mock.calls.length, 0);
    });

    it('activates a deactivated verified customer without issuing a session', async () => {
      getUserByPhone.mock.mockImplementation(async () => verifiedUser(false));
      comparePassword.mock.mockImplementation(async () => true);
      activateAccount.mock.mockImplementation(async () => ({ customerId: 4, isActive: true }));

      assert.deepEqual(
        await service.activateAccount({ phoneNumber: '+970599000001', password: 'password1' }),
        { customerId: 4, isActive: true },
      );
      assert.deepEqual(activateAccount.mock.calls[0].arguments, [4]);
      assert.equal(signAccessToken.mock.calls.length, 0);
    });
  });

  describe('createrefreshToken', () => {
    it('rotates the refresh token and issues a new session', async () => {
      verifyRefreshToken.mock.mockImplementation(() => ({ sub: '9', typ: 'refresh' }));
      parseUserIdFromSub.mock.mockImplementation(() => 9);
      consumeRefreshToken.mock.mockImplementation(async () => undefined);
      getActiveCustomer.mock.mockImplementation(async () => ({
        ...customer,
        user: { ...customer.user, phoneVerified: true },
      }));

      assert.deepEqual(await service.createrefreshToken({ refreshToken: 'old-refresh' }), session);
      assert.deepEqual(consumeRefreshToken.mock.calls[0].arguments, ['old-refresh']);
      assert.deepEqual(getActiveCustomer.mock.calls[0].arguments, [{ userId: 9 }]);
    });

    it('returns 401 when the refresh token is invalid', async () => {
      verifyRefreshToken.mock.mockImplementation(() => {
        throw new Error('invalid');
      });

      await assert.rejects(
        () => service.createrefreshToken({ refreshToken: 'bad' }),
        assertAppError(401, AUTH_ERRORS.UNAUTHENTICATED),
      );
      assert.equal(consumeRefreshToken.mock.calls.length, 0);
    });
  });

  describe('logout', () => {
    it('revokes the presented refresh token', async () => {
      verifyRefreshToken.mock.mockImplementation(() => ({ sub: '9', typ: 'refresh' }));
      parseUserIdFromSub.mock.mockImplementation(() => 9);
      revokePresentedToken.mock.mockImplementation(async () => undefined);

      assert.equal(await service.logout({ refreshToken: 'raw-refresh' }), undefined);
      assert.deepEqual(revokePresentedToken.mock.calls[0].arguments, [9, 'raw-refresh']);
    });

    it('returns 401 when the refresh token is invalid', async () => {
      verifyRefreshToken.mock.mockImplementation(() => {
        throw new Error('invalid');
      });

      await assert.rejects(
        () => service.logout({ refreshToken: 'bad' }),
        assertAppError(401, AUTH_ERRORS.UNAUTHENTICATED),
      );
      assert.equal(revokePresentedToken.mock.calls.length, 0);
    });
  });
});
