import { EntityManager, IsNull, MoreThan, Repository } from 'typeorm';
import { AppDataSource } from '../database/data-source';
import { RefreshToken } from '../models';
import { InsertRefreshTokenData } from '../types/refresh-token';

export class RefreshTokenRepository {
  private refreshTokens(manager?: EntityManager): Repository<RefreshToken> {
    return (manager ?? AppDataSource.manager).getRepository(RefreshToken);
  }

  async insertRefreshToken(data: InsertRefreshTokenData): Promise<RefreshToken> {
    const refreshTokens = this.refreshTokens();

    return refreshTokens.save(refreshTokens.create(data));
  }

  /** One conditional UPDATE, so only one of several simultaneous calls gets `true` for a token. */
  async revokeValidRefreshToken(tokenHash: string, userId?: number): Promise<boolean> {
    const now = new Date();
    const result = await this.refreshTokens().update(
      {
        tokenHash,
        revokedAt: IsNull(),
        expiresAt: MoreThan(now),
        ...(userId !== undefined && { userId }),
      },
      { revokedAt: now },
    );

    return result.affected === 1;
  }

  async revokeAllByUserId(userId: number, manager?: EntityManager): Promise<void> {
    await this.refreshTokens(manager).update({ userId, revokedAt: IsNull() }, { revokedAt: new Date() });
  }
}

export const refreshTokenRepository = new RefreshTokenRepository();
