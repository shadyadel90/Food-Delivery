import assert from 'node:assert/strict';
import { afterEach, before, beforeEach, describe, it, mock } from 'node:test';
import { UpdateQueryBuilder } from 'typeorm';
import { AppDataSource } from '../../src/database/data-source';
import { RefreshTokenRepository } from '../../src/repositories/refresh-token.repository';

const now = new Date('2026-12-29T10:00:00Z');

describe('RefreshTokenRepository.revokeValidRefreshToken', () => {
  const repository = new RefreshTokenRepository();
  let statements: Array<[string, unknown[]]>;
  let affected: number;

  before(async () => {
    // Loads the entities so the real SQL can be built. No database connection is opened.
    await (AppDataSource as unknown as { buildMetadatas(): Promise<void> }).buildMetadatas();
  });

  beforeEach(() => {
    statements = [];
    affected = 1;
    mock.timers.enable({ apis: ['Date'], now });
    mock.method(
      UpdateQueryBuilder.prototype,
      'execute',
      async function (this: UpdateQueryBuilder<object>) {
        statements.push(this.getQueryAndParameters() as [string, unknown[]]);
        return { affected, raw: [], generatedMaps: [] };
      },
    );
  });

  afterEach(() => {
    mock.restoreAll();
    mock.timers.reset();
  });

  it('checks the hash, revoked_at and expires_at in the single UPDATE', async () => {
    await repository.revokeValidRefreshToken('token-hash');

    assert.equal(statements.length, 1);
    const [sql, parameters] = statements[0];
    assert.match(sql, /^UPDATE "refresh_token" SET "revoked_at" = \$1 WHERE /);
    assert.match(sql, /"token_hash" = \$2 AND "revoked_at" IS NULL AND "expires_at" > \$3/);
    assert.doesNotMatch(sql, /"user_id"/);
    assert.deepEqual(parameters, [now, 'token-hash', now]);
  });

  it('also requires the owner when a user id is given', async () => {
    await repository.revokeValidRefreshToken('token-hash', 9);

    const [sql, parameters] = statements[0];
    assert.match(sql, /"expires_at" > \$3 AND "user_id" = \$4/);
    assert.deepEqual(parameters, [now, 'token-hash', now, 9]);
  });

  it('returns true when a row changed', async () => {
    assert.equal(await repository.revokeValidRefreshToken('token-hash'), true);
  });

  it('returns false when no row changed', async () => {
    affected = 0;

    assert.equal(await repository.revokeValidRefreshToken('token-hash'), false);
  });
});
