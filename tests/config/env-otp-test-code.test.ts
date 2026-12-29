import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import { pathToFileURL } from 'node:url';

const envFile = path.resolve('src/config/env.ts');
const tsxLoader = pathToFileURL(require.resolve('tsx')).href;

// dotenv reads .env from the working directory, so the child runs in an empty one.
const emptyDir = mkdtempSync(path.join(tmpdir(), 'env-otp-'));

after(() => rmSync(emptyDir, { recursive: true, force: true }));

const readOtpTestCodeEnabled = (overrides: Record<string, string>): unknown => {
  // The child gets only these variables; nothing comes from the parent's NODE_ENV or .env.
  const result = spawnSync(
    process.execPath,
    [
      '--import',
      tsxLoader,
      '-e',
      `console.log(JSON.stringify(require(${JSON.stringify(envFile)}).env.otpTestCodeEnabled))`,
    ],
    {
      cwd: emptyDir,
      encoding: 'utf8',
      env: {
        PATH: process.env.PATH,
        DATABASE_HOST: 'localhost',
        DATABASE_USER: 'food_delivery',
        DATABASE_PASSWORD: 'food_delivery',
        DATABASE_NAME: 'food_delivery',
        JWT_ACCESS_SECRET: 'test_access_secret_must_be_32_chars',
        JWT_REFRESH_SECRET: 'test_refresh_secret_must_be_32_chars',
        ...overrides,
      },
    },
  );

  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
};

describe('env.otpTestCodeEnabled', () => {
  it('is off when NODE_ENV and the setting are missing', () => {
    assert.equal(readOtpTestCodeEnabled({}), false);
  });

  it('is off in development when the setting is missing', () => {
    assert.equal(readOtpTestCodeEnabled({ NODE_ENV: 'development' }), false);
  });

  it('is on in development when the setting is true', () => {
    assert.equal(
      readOtpTestCodeEnabled({ NODE_ENV: 'development', OTP_TEST_CODE_ENABLED: 'true' }),
      true,
    );
  });

  it('stays off in production when the setting is true', () => {
    assert.equal(
      readOtpTestCodeEnabled({ NODE_ENV: 'production', OTP_TEST_CODE_ENABLED: 'true' }),
      false,
    );
  });

  it('is on when NODE_ENV is missing and the setting is true', () => {
    assert.equal(readOtpTestCodeEnabled({ OTP_TEST_CODE_ENABLED: 'true' }), true);
  });
});
