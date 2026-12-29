import type { EntityManager } from 'typeorm';
import { createHmac, randomInt } from 'crypto';
import { env } from '../config';
import { AppError, AUTH_ERRORS } from '../errors';
import { Otp } from '../models';
import { otpRepository } from '../repositories/otp.repository';
import {
  CreatedOtp,
  OTP_DEV_BYPASS_CODE,
  OTP_DIGIT_COUNT,
  OTP_MAX_ATTEMPTS,
  OTP_TTL_MS,
} from '../types/otp';

export class OtpService {
  async createOtp(userId: number, manager?: EntityManager): Promise<CreatedOtp> {
    await otpRepository.invalidateUnusedOtpByUserId(userId, manager);
    const code = this.generateCode();
    await otpRepository.insertOtp(
      {
        userId,
        codeHash: this.hashCode(code),
        expiresAt: new Date(Date.now() + OTP_TTL_MS),
      },
      manager,
    );

    return { code };
  }

  async verifyOtp(userId: number, code: string): Promise<void> {
    if (env.otpTestCodeEnabled && code === OTP_DEV_BYPASS_CODE) {
      await this.consumeLatestUnusedOtp(userId);
      return;
    }

    const otp = await this.getLatestOtp(userId);
    this.checkOtpExpiration(otp);
    await this.checkOtpLock(otp);
    await this.checkOtpCode(otp, code);
    await otpRepository.markOtpAsUsed(otp.otpId);
  }

  private async consumeLatestUnusedOtp(userId: number): Promise<void> {
    const otp = await otpRepository.getLatestUnusedOtpByUserId(userId);

    if (otp) {
      await otpRepository.markOtpAsUsed(otp.otpId);
    }
  }

  private async getLatestOtp(userId: number): Promise<Otp> {
    const otp = await otpRepository.getLatestUnusedOtpByUserId(userId);

    if (!otp) {
      throw AppError.badRequest(AUTH_ERRORS.REQUEST_NEW_CODE);
    }

    return otp;
  }

  private checkOtpExpiration(otp: Otp): void {
    if (otp.expiresAt.getTime() <= Date.now()) {
      throw AppError.badRequest(AUTH_ERRORS.REQUEST_NEW_CODE);
    }
  }

  private async checkOtpLock(otp: Otp): Promise<void> {
    if (otp.attemptCount < OTP_MAX_ATTEMPTS) {
      return;
    }

    await otpRepository.markOtpAsUsed(otp.otpId);
    throw AppError.tooManyRequests(AUTH_ERRORS.REQUEST_NEW_CODE);
  }

  private async checkOtpCode(otp: Otp, code: string): Promise<void> {
    if (otp.codeHash === this.hashCode(code)) {
      return;
    }

    await otpRepository.incrementOtpAttempts(otp.otpId);
    throw AppError.badRequest(AUTH_ERRORS.INCORRECT_CODE);
  }

  private generateCode(): string {
    const max = 10 ** OTP_DIGIT_COUNT;

    return randomInt(0, max).toString().padStart(OTP_DIGIT_COUNT, '0');
  }

  private hashCode(code: string): string {
    return createHmac('sha256', env.jwt.accessSecret).update(code).digest('hex');
  }
}

export const otpService = new OtpService();
