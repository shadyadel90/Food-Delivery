import { env } from '../../config';
import { RoleName, UserTypeName } from '../../enums';
import { AppError, AUTH_ERRORS, CUSTOMER_ERRORS } from '../../errors';
import { Customer, User } from '../../models';
import {
  getAccessExpiresInSeconds,
  parseUserIdFromSub,
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
} from '../../shared/jwt';
import { comparePassword, logger } from '../../shared';
import { OTP_DEV_BYPASS_CODE } from '../../types/otp';
import {
  AuthSession,
  ForgotPasswordInput,
  LoginInput,
  LoginWithOtpInput,
  RefreshInput,
  RegisterCustomerInput,
  RegisterCustomerResult,
  ResendOtpInput,
  ResetPasswordInput,
  SendLoginOtpInput,
  VerifyPhoneInput,
} from '../../types/auth';
import { ActivateAccountResult } from '../../types/customer';
import { customerAuthRepository } from '../../repositories/customer-auth.repository';
import { cartService } from '../cart.service';
import { customerService } from './customer.service';
import { otpService } from '../otp.service';
import { refreshTokenService } from '../refresh-token.service';
import { userService } from '../user.service';

export class CustomerAuthService {
  async registerCustomer(input: RegisterCustomerInput): Promise<RegisterCustomerResult> {
    await userService.checkPhoneAndEmailAreAvailable(input.phoneNumber, input.email);

    const { customer, otp } = await customerAuthRepository.runInTransaction(async (manager) => {
      const user = await userService.createUserWithTypeCustomer(input, manager);
      const [customer, otp] = await Promise.all([
        customerService.createCustomer(user.userId, manager),
        otpService.createOtp(user.userId, manager),
      ]);

      return { customer, otp };
    });

    this.queueOtpSms(input.phoneNumber, otp.code);

    return { customerId: customer.customerId };
  }

  async verifyPhone(input: VerifyPhoneInput): Promise<AuthSession> {
    const customer = await customerService.getCustomerById(input.customerId);
    this.checkCustomerIsAlreadyVerified(customer);
    await otpService.verifyOtp(customer.userId, input.otp);
    await userService.markPhoneVerified(customer.userId);
    await cartService.createCartForCustomer(customer.customerId);

    return this.issueCustomerSession(customer);
  }

  async resendOtp(input: ResendOtpInput): Promise<RegisterCustomerResult> {
    const customer = await customerService.getCustomerById(input.customerId);
    this.checkCustomerIsAlreadyVerified(customer);
    const otp = await otpService.createOtp(customer.userId);
    this.queueOtpSms(customer.user.phone, otp.code);

    return { customerId: customer.customerId };
  }

  async forgotPassword(input: ForgotPasswordInput): Promise<void> {
    const user = await this.findEligibleCustomer(input.phoneNumber);

    if (!user) {
      return;
    }

    const otp = await otpService.createOtp(user.userId);
    this.queueOtpSms(user.phone, otp.code);
  }

  async resetPassword(input: ResetPasswordInput): Promise<void> {
    const user = await this.findEligibleCustomer(input.phoneNumber);

    if (!user) {
      throw AppError.badRequest(AUTH_ERRORS.INCORRECT_CODE);
    }

    await otpService.verifyOtp(user.userId, input.otp);
    await customerAuthRepository.runInTransaction(async (manager) => {
      await userService.replacePassword(user.userId, input.password, manager);
      await refreshTokenService.revokeAllForUser(user.userId, manager);
    });
  }

  async login(input: LoginInput): Promise<AuthSession> {
    const user = await userService.getUserByPhone(input.phoneNumber);
    await this.checkInvalidPassword(input.password, user.password);
    const customer = this.checkIfCustomerIsActiveAndVerified(user);

    return this.issueCustomerSession(customer);
  }

  async sendLoginOtp(input: SendLoginOtpInput): Promise<void> {
    const user = await this.findEligibleCustomer(input.phoneNumber);

    if (!user) {
      return;
    }

    const otp = await otpService.createOtp(user.userId);
    this.queueOtpSms(user.phone, otp.code);
  }

  async loginWithOtp(input: LoginWithOtpInput): Promise<AuthSession> {
    const user = await this.findEligibleCustomer(input.phoneNumber);

    if (!user?.customer) {
      throw AppError.badRequest(AUTH_ERRORS.INCORRECT_CODE);
    }

    await otpService.verifyOtp(user.userId, input.otp);

    return this.issueCustomerSession(user.customer);
  }

  async activateAccount(input: LoginInput): Promise<ActivateAccountResult> {
    const user = await userService.getUserByPhone(input.phoneNumber);
    await this.checkInvalidPassword(input.password, user.password);
    const customer = this.checkVerifiedCustomer(user);

    if (customer.isActive) {
      return {
        customerId: customer.customerId,
        isActive: true,
      };
    }

    return customerService.activateAccount(customer.customerId);
  }

  async createrefreshToken(input: RefreshInput): Promise<AuthSession> {
    const userId = this.getRefreshUserId(input.refreshToken);
    await refreshTokenService.consumeRefreshToken(input.refreshToken);
    const customer = await customerService.getActiveCustomer({ userId });

    return this.issueCustomerSession(customer);
  }

  async logout(input: RefreshInput): Promise<void> {
    const userId = this.getRefreshUserId(input.refreshToken);
    await refreshTokenService.revokePresentedToken(userId, input.refreshToken);
  }

  private async issueCustomerSession(customer: Customer): Promise<AuthSession> {
    const accessToken = signAccessToken({
      userId: customer.userId,
      role: RoleName.CUSTOMER,
    });
    const refreshToken = signRefreshToken(customer.userId);
    await refreshTokenService.insertRefreshToken(customer.userId, refreshToken);

    return {
      accessToken,
      refreshToken,
      tokenType: 'Bearer',
      expiresIn: getAccessExpiresInSeconds(),
      customerId: customer.customerId,
    };
  }

  private queueOtpSms(phone: string | null, code: string): void {
    // TODO: send OTP via SMS
    if (env.isDevelopment) {
      const testCodeNote = env.otpTestCodeEnabled ? ` (test code: ${OTP_DEV_BYPASS_CODE})` : '';
      logger.info(`OTP for ${phone}: ${code}${testCodeNote}`);
    }
  }

  private checkCustomerIsAlreadyVerified(customer: Customer): void {
    if (customer.user?.phoneVerified) {
      throw AppError.conflict(AUTH_ERRORS.PHONE_ALREADY_VERIFIED);
    }
  }

  private async checkInvalidPassword(password: string, hashedPassword: string): Promise<void> {
    const matches = await comparePassword(password, hashedPassword);

    if (!matches) {
      throw AppError.unauthorized(AUTH_ERRORS.INVALID_CREDENTIALS);
    }
  }

  private async findEligibleCustomer(phoneNumber: string): Promise<User | null> {
    const user = await userService.findUserByPhone(phoneNumber);

    if (!user?.customer || user.userType?.name !== UserTypeName.CUSTOMER) {
      return null;
    }

    if (!user.phoneVerified || !user.customer.isActive) {
      return null;
    }

    return user;
  }

  private checkVerifiedCustomer(user: User): Customer {
    const customer = user.customer;

    if (!customer || user.userType?.name !== UserTypeName.CUSTOMER) {
      throw AppError.unauthorized(AUTH_ERRORS.INVALID_CREDENTIALS);
    }

    if (!user.phoneVerified) {
      throw AppError.forbidden(AUTH_ERRORS.PHONE_NOT_VERIFIED);
    }

    return customer;
  }

  private checkIfCustomerIsActiveAndVerified(user: User): Customer {
    const customer = this.checkVerifiedCustomer(user);

    if (!customer.isActive) {
      throw AppError.forbidden(CUSTOMER_ERRORS.ACCOUNT_DEACTIVATED);
    }

    return customer;
  }

  private getRefreshUserId(token: string): number {
    try {
      return parseUserIdFromSub(verifyRefreshToken(token).sub);
    } catch {
      throw AppError.unauthorized(AUTH_ERRORS.UNAUTHENTICATED);
    }
  }
}

export const customerAuthService = new CustomerAuthService();
