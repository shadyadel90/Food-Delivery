import assert from 'node:assert/strict';
import { afterEach, before, beforeEach, describe, it, mock } from 'node:test';
import { UpdateQueryBuilder } from 'typeorm';
import { AppDataSource } from '../../src/database/data-source';
import { OtpRepository } from '../../src/repositories/otp.repository';
import { OTP_MAX_ATTEMPTS } from '../../src/types/otp';

const now = new Date('2026-12-29T10:00:00Z');

describe('OtpRepository conditional updates', () => {
  const repository = new OtpRepository();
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

  it('counts an attempt only on an unused, unexpired code below the limit, in one UPDATE', async () => {
    assert.equal(await repository.claimOtpAttempt(11), true);

    assert.equal(statements.length, 1);
    const [sql, parameters] = statements[0];
    assert.match(sql, /^UPDATE "otp" SET "attempt_count" = "attempt_count" \+ 1 WHERE /);
    assert.match(
      sql,
      /"otp_id" = \$1 AND "used_at" IS NULL AND "expires_at" > \$2 AND "attempt_count" < \$3/,
    );
    assert.deepEqual(parameters, [11, now, OTP_MAX_ATTEMPTS]);
  });

  it('marks a code as used only when it is still unused, in one UPDATE', async () => {
    assert.equal(await repository.markOtpAsUsed(11), true);

    assert.equal(statements.length, 1);
    const [sql, parameters] = statements[0];
    assert.match(sql, /^UPDATE "otp" SET "used_at" = \$1 WHERE /);
    assert.match(sql, /"otp_id" = \$2 AND "used_at" IS NULL/);
    assert.deepEqual(parameters, [now, 11]);
  });

  it('returns false when no row changed', async () => {
    affected = 0;

    assert.equal(await repository.claimOtpAttempt(11), false);
    assert.equal(await repository.markOtpAsUsed(11), false);
  });
});
