import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';
import type { Request, Response } from 'express';
import { QueryFailedError } from 'typeorm';
import { AppError } from '../../src/errors';
import { errorHandlerMiddleware } from '../../src/middlewares/error-handler.middleware';
import { logger } from '../../src/shared/logger';

const SECRET = 'Zq7VnKx2Rw9';

const logError = mock.method(logger, 'error', () => logger);

afterEach(() => {
  logError.mock.resetCalls();
});

describe('errorHandlerMiddleware', () => {
  it('an_operational_app_error_keeps_its_status_message_and_details_and_is_not_logged', () => {
    const result = handle(AppError.conflict('Cart is stale', { itemId: 4 }));

    assert.deepEqual(result, {
      status: 409,
      body: { success: false, message: 'Cart is stale', details: { itemId: 4 } },
    });
    assert.equal(logError.mock.callCount(), 0);
  });

  it('a_non_operational_app_error_keeps_its_answer_and_is_logged_without_details', () => {
    const result = handle(new AppError('Broken setup', 503, { password: SECRET }, false));

    assert.equal(result.status, 503);
    assert.equal(logError.mock.callCount(), 1);
    assert.match(loggedText(), /Broken setup/);
    assert.ok(!loggedText().includes(SECRET));
  });

  it('a_failed_query_is_logged_with_code_and_stack_but_without_its_parameters', () => {
    const driverError = Object.assign(new Error('duplicate key value violates unique constraint'), {
      code: '23505',
      detail: `Key (password)=(${SECRET}) already exists.`,
    });
    const error = new QueryFailedError('INSERT INTO "user" VALUES ($1)', [SECRET], driverError);

    const result = handle(error);

    assert.equal(result.status, 500);
    assert.ok(!JSON.stringify(result.body).includes(SECRET));
    assert.ok(!loggedText().includes(SECRET));
    assert.match(loggedText(), /QueryFailedError/);
    assert.match(loggedText(), /duplicate key value/);
    assert.match(loggedText(), /23505/);
    assert.match(loggedText(), /error-handler\.middleware\.test\.ts/);
  });

  it('an_unexpected_error_carrying_a_body_is_logged_without_it', () => {
    const result = handle(Object.assign(new Error('boom'), { body: SECRET, parameters: [SECRET] }));

    assert.equal(result.status, 500);
    assert.match(loggedText(), /boom/);
    assert.ok(!loggedText().includes(SECRET));
  });

  it('a_thrown_value_that_is_not_an_error_is_logged_without_its_content', () => {
    const result = handle({ password: SECRET });

    assert.deepEqual(result, {
      status: 500,
      body: { success: false, message: 'Internal server error' },
    });
    assert.equal(logError.mock.callCount(), 1);
    assert.ok(!loggedText().includes(SECRET));
  });

  it('an_error_that_only_has_a_4xx_status_is_still_a_server_error', () => {
    const upstream = Object.assign(new Error('upstream refused'), { status: 404 });
    const decoding = new URIError('URI malformed');

    assert.equal(handle(upstream).status, 500);
    assert.equal(handle(decoding).status, 500);
    assert.equal(logError.mock.callCount(), 2);
  });

  it('a_5xx_http_error_is_not_turned_into_a_client_error', () => {
    const error = Object.assign(new Error('stream encoding should not be set'), {
      status: 500,
      expose: false,
      type: 'stream.encoding.set',
    });

    assert.equal(handle(error).status, 500);
    assert.equal(logError.mock.callCount(), 1);
  });

  it('another_exposed_4xx_keeps_its_status_with_a_message_of_our_own', () => {
    const error = Object.assign(new Error(SECRET), { status: 406, expose: true });

    assert.deepEqual(handle(error), {
      status: 406,
      body: { success: false, message: 'Request could not be processed' },
    });
    assert.ok(!loggedText().includes(SECRET));
  });
});

function handle(error: unknown): { status: number; body: unknown } {
  const result = { status: 0, body: undefined as unknown };
  const res = {
    status(code: number) {
      result.status = code;
      return this;
    },
    json(body: unknown) {
      result.body = body;
      return this;
    },
  };

  errorHandlerMiddleware(error, {} as Request, res as unknown as Response, () => undefined);
  return result;
}

/** Everything the logger would serialise, plus the text an Error keeps in non-enumerable fields. */
function loggedText(): string {
  return JSON.stringify(
    logError.mock.calls.map((call) => call.arguments),
    (_key, value) =>
      value instanceof Error ? { ...value, message: value.message, stack: value.stack } : value,
  );
}
