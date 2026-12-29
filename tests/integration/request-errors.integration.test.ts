import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, beforeEach, describe, it } from 'node:test';
import { Writable } from 'node:stream';
import { gzipSync } from 'node:zlib';
import winston from 'winston';
import { env } from '../../src/config';
import { createApp } from '../../src/app';
import { logger } from '../../src/shared/logger';

const PASSWORD = 'Zq7VnKx2Rw9';
const FRAGMENTS = [PASSWORD, PASSWORD.slice(0, 5), PASSWORD.slice(-5)];

let server: Server;
let baseUrl: string;
let logged = '';

const capture = new winston.transports.Stream({
  stream: new Writable({
    write(chunk, _encoding, done) {
      logged += String(chunk);
      done();
    },
  }),
});

before(async () => {
  logger.transports.forEach((transport) => {
    transport.silent = true;
  });
  logger.add(capture);

  const app = createApp();
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}${env.apiPrefix}`;
});

after(async () => {
  logger.remove(capture);
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
});

beforeEach(() => {
  logged = '';
});

describe('requests that cannot be read', () => {
  it('the_capture_really_sees_what_the_logger_writes', async () => {
    logger.error('capture check');
    await flushLogger();

    assert.match(logged, /capture check/);
  });

  it('broken_json_answers_400_without_repeating_the_body', async () => {
    const bodies = [
      `{"phoneNumber":"+970599000001","password":"${PASSWORD}"`,
      `{"password":"${PASSWORD}",}`,
      `{"password":${PASSWORD}}`,
      PASSWORD,
    ];

    for (const body of bodies) {
      await assertRefused({ body }, 400, 'Request body is malformed');
    }
  });

  it('a_json_body_over_the_size_limit_answers_413', async () => {
    const body = JSON.stringify({ password: PASSWORD, filler: 'x'.repeat(200_000) });

    await assertRefused({ body }, 413, 'Request body is too large');
  });

  it('an_urlencoded_body_over_the_size_limit_answers_413', async () => {
    const body = `password=${PASSWORD}&filler=${'x'.repeat(200_000)}`;

    await assertRefused({ body, type: FORM }, 413, 'Request body is too large');
  });

  it('too_many_urlencoded_fields_answer_413', async () => {
    const body = `password=${PASSWORD}${'&a=1'.repeat(1_100)}`;

    await assertRefused({ body, type: FORM }, 413, 'Request body is too large');
  });

  it('an_urlencoded_body_nested_too_deep_answers_400', async () => {
    const body = `password${'[a]'.repeat(40)}=${PASSWORD}`;

    await assertRefused({ body, type: FORM }, 400, 'Request body is malformed');
  });

  it('an_unsupported_charset_answers_415', async () => {
    const body = JSON.stringify({ password: PASSWORD });
    const message = 'Request body encoding is not supported';

    await assertRefused({ body, type: `application/json; charset=${PASSWORD}` }, 415, message);
    await assertRefused({ body: `password=${PASSWORD}`, type: `${FORM}; charset=koi8-r` }, 415, message);
  });

  it('an_unsupported_content_encoding_answers_415', async () => {
    await assertRefused(
      { body: JSON.stringify({ password: PASSWORD }), encoding: PASSWORD },
      415,
      'Request body encoding is not supported',
    );
  });

  it('a_damaged_compressed_body_answers_400', async () => {
    const packed = gzipSync(JSON.stringify({ password: PASSWORD }));

    await assertRefused(
      { body: packed.subarray(0, packed.length - 12), encoding: 'gzip' },
      400,
      'Request body is malformed',
    );
    await assertRefused({ body: PASSWORD, encoding: 'gzip' }, 400, 'Request body is malformed');
  });

  it('malformed_percent_encoding_in_the_url_answers_400', async () => {
    const response = await fetch(`${baseUrl}/restaurants/${PASSWORD}%E0%A4%A`);
    const text = await response.text();
    await flushLogger();

    assert.equal(response.status, 400);
    assert.deepEqual(JSON.parse(text), { success: false, message: 'Request URL is malformed' });
    assertNoSecret(text);
  });

  it('a_readable_body_still_reaches_validation', async () => {
    const response = await send({ body: JSON.stringify({ password: PASSWORD }) });
    const body = (await response.json()) as { success: boolean; message: string };

    assert.equal(response.status, 400);
    assert.equal(body.success, false);
    assert.notEqual(body.message, 'Request body is malformed');
  });
});

const FORM = 'application/x-www-form-urlencoded';

type RawRequest = { body: string | Buffer; type?: string; encoding?: string };

function send({ body, type = 'application/json', encoding }: RawRequest): Promise<Response> {
  return fetch(`${baseUrl}/customers/login`, {
    method: 'POST',
    headers: { 'content-type': type, ...(encoding ? { 'content-encoding': encoding } : {}) },
    body: body as BodyInit,
  });
}

async function assertRefused(request: RawRequest, status: number, message: string): Promise<void> {
  const response = await send(request);
  const text = await response.text();
  await flushLogger();

  assertNoSecret(text);
  assert.equal(response.status, status);
  assert.deepEqual(JSON.parse(text), { success: false, message });
}

function assertNoSecret(answer: string): void {
  for (const fragment of FRAGMENTS) {
    assert.ok(!logged.includes(fragment), 'part of the request reached the log');
    assert.ok(!answer.includes(fragment), 'part of the request reached the answer');
  }
}

function flushLogger(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 10));
}
