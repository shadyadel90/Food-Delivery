import { EntityManager, IsNull, LessThan, MoreThan, Repository } from 'typeorm';
import { AppDataSource } from '../database/data-source';
import { Otp } from '../models';
import { InsertOtpData, OTP_MAX_ATTEMPTS } from '../types/otp';

export class OtpRepository {
  private otps(manager?: EntityManager): Repository<Otp> {
    return (manager ?? AppDataSource.manager).getRepository(Otp);
  }

  async insertOtp(data: InsertOtpData, manager?: EntityManager): Promise<Otp> {
    const otps = this.otps(manager);

    return otps.save(otps.create(data));
  }

  async getLatestUnusedOtpByUserId(userId: number): Promise<Otp | null> {
    return this.otps().findOne({
      where: { userId, usedAt: IsNull() },
      order: { createdAt: 'DESC' },
    });
  }

  async findOtpById(otpId: number): Promise<Otp | null> {
    return this.otps().findOne({ where: { otpId } });
  }

  /**
   * Counts a guess before it is compared. One conditional UPDATE, so simultaneous calls get `true`
   * at most OTP_MAX_ATTEMPTS times for a code.
   */
  async claimOtpAttempt(otpId: number): Promise<boolean> {
    const result = await this.otps().update(
      {
        otpId,
        usedAt: IsNull(),
        expiresAt: MoreThan(new Date()),
        attemptCount: LessThan(OTP_MAX_ATTEMPTS),
      },
      { attemptCount: () => '"attempt_count" + 1' },
    );

    return result.affected === 1;
  }

  /** One conditional UPDATE, so only one of several simultaneous calls gets `true` for a code. */
  async markOtpAsUsed(otpId: number): Promise<boolean> {
    const result = await this.otps().update({ otpId, usedAt: IsNull() }, { usedAt: new Date() });

    return result.affected === 1;
  }

  async invalidateUnusedOtpByUserId(userId: number, manager?: EntityManager): Promise<void> {
    await this.otps(manager).update({ userId, usedAt: IsNull() }, { usedAt: new Date() });
  }
}

export const otpRepository = new OtpRepository();
