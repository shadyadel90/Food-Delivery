import type { EntityManager } from 'typeorm';
import { AppError, AUTH_ERRORS } from '../errors';
import { refreshTokenRepository } from '../repositories/refresh-token.repository';
import { getRefreshTokenExpiresAt, hashRefreshToken } from '../shared/jwt';

export class RefreshTokenService {
  async insertRefreshToken(userId: number, rawToken: string): Promise<void> {
    await refreshTokenRepository.insertRefreshToken({
      userId,
      tokenHash: hashRefreshToken(rawToken),
      expiresAt: getRefreshTokenExpiresAt(),
    });
  }

  async consumeRefreshToken(rawToken: string): Promise<void> {
    const consumed = await refreshTokenRepository.revokeValidRefreshToken(hashRefreshToken(rawToken));

    if (!consumed) {
      throw AppError.unauthorized(AUTH_ERRORS.UNAUTHENTICATED);
    }
  }

  async revokePresentedToken(userId: number, rawToken: string): Promise<void> {
    await refreshTokenRepository.revokeValidRefreshToken(hashRefreshToken(rawToken), userId);
  }

  async revokeAllForUser(userId: number, manager?: EntityManager): Promise<void> {
    await refreshTokenRepository.revokeAllByUserId(userId, manager);
  }
}

export const refreshTokenService = new RefreshTokenService();
