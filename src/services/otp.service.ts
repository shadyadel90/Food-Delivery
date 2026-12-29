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
    await this.claimAttempt(otp.otpId);
    this.checkOtpCode(otp, code);
    await this.useOtp(otp.otpId);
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

  private async claimAttempt(otpId: number): Promise<void> {
    if (await otpRepository.claimOtpAttempt(otpId)) {
      return;
    }

    const otp = await otpRepository.findOtpById(otpId);

    // A locked code is not marked as used: the fifth guess may be right and still on its way to
    // use it. No later guess can claim an attempt, so the code is dead either way.
    if (otp && !otp.usedAt && !this.isExpired(otp) && otp.attemptCount >= OTP_MAX_ATTEMPTS) {
      throw AppError.tooManyRequests(AUTH_ERRORS.REQUEST_NEW_CODE);
    }

    throw AppError.badRequest(AUTH_ERRORS.REQUEST_NEW_CODE);
  }

  private isExpired(otp: Otp): boolean {
    return otp.expiresAt.getTime() <= Date.now();
  }

  private checkOtpCode(otp: Otp, code: string): void {
    if (otp.codeHash !== this.hashCode(code)) {
      throw AppError.badRequest(AUTH_ERRORS.INCORRECT_CODE);
    }
  }

  private async useOtp(otpId: number): Promise<void> {
    if (!(await otpRepository.markOtpAsUsed(otpId))) {
      throw AppError.badRequest(AUTH_ERRORS.REQUEST_NEW_CODE);
    }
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
