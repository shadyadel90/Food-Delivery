import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { RoleName } from '../../src/enums';
import { readClientIp } from '../../src/middlewares/client-ip';
import { DEVICE_ID_COOKIE_NAME } from '../../src/middlewares/device-identity.middleware';
import {
  authAccountRateLimitKey,
  authDeviceRateLimitKey,
  generalRateLimitKey,
} from '../../src/middlewares/rate-limit-key';
import {
  createAuthAccountRateLimiter,
  createAuthDeviceRateLimiter,
  createGeneralRateLimiter,
  createGeneralRateLimiters,
  createStrictAuthLimiters,
} from '../../src/middlewares/rate-limit.middleware';
import { hashRefreshToken, signAccessToken } from '../../src/shared/jwt';

const HOME_IP = '203.0.113.10';
const MOBILE_IP = '203.0.113.20';
const PHONE = '+970599000001';
const OTHER_PHONE = '+970599000002';
const FIRST_DEVICE_ID = '11111111-1111-4111-8111-111111111111';
const SECOND_DEVICE_ID = '22222222-2222-4222-8222-222222222222';
const IPHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 Version/18.2 Mobile/15E148 Safari/604.1';
const ANDROID_UA =
  'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/130.0.0.0 Mobile Safari/537.36';

describe('client address', () => {
  it('a_direct_connection_uses_the_socket_address', () => {
    const req = credentialRequest({ ip: HOME_IP });

    const address = readClientIp(req, false);

    assert.equal(address, HOME_IP);
  });

  it('a_cloudflare_header_is_ignored_when_no_proxy_is_trusted', () => {
    const req = credentialRequest({ ip: HOME_IP, cloudflareIp: '198.51.100.8' });

    const address = readClientIp(req, false);

    assert.equal(address, HOME_IP);
  });

  it('a_trusted_proxy_uses_the_cloudflare_visitor_address', () => {
    const req = credentialRequest({ ip: '10.0.0.1', cloudflareIp: '198.51.100.8' });

    const address = readClientIp(req, 1);

    assert.equal(address, '198.51.100.8');
  });

  it('a_trusted_proxy_ignores_a_cloudflare_header_that_is_not_an_address', () => {
    const req = credentialRequest({ ip: HOME_IP, cloudflareIp: '198.51.100.8, 203.0.113.1' });

    const address = readClientIp(req, 1);

    assert.equal(address, HOME_IP);
  });
});

describe('who shares a general budget', () => {
  it('a_signed_in_caller_is_limited_as_that_user', () => {
    const token = signAccessToken({ userId: 9, role: RoleName.CUSTOMER });
    const req = credentialRequest({
      authorization: `Bearer ${token}`,
      deviceId: FIRST_DEVICE_ID,
    });

    const key = generalRateLimitKey(req);

    assert.equal(key, 'user:9');
  });

  it('a_guest_with_a_verified_device_cookie_is_limited_as_that_device', () => {
    const req = credentialRequest({
      authorization: 'Bearer not-a-token',
      deviceId: FIRST_DEVICE_ID,
    });

    const key = generalRateLimitKey(req);

    assert.equal(key, `device:${FIRST_DEVICE_ID}`);
  });

  it('a_guest_without_a_verified_device_cookie_is_limited_by_device_fingerprint', () => {
    const req = credentialRequest({
      authorization: 'Bearer not-a-token',
      userAgent: IPHONE_UA,
    });

    const key = generalRateLimitKey(req);

    assert.match(key, /^fp:203\.0\.113\.10:[0-9a-f]{32}$/);
  });
});

describe('who shares a credential budget', () => {
  it('an_auth_request_with_a_verified_device_cookie_is_keyed_by_device', () => {
    const req = credentialRequest({ deviceId: FIRST_DEVICE_ID });

    const key = authDeviceRateLimitKey(req);

    assert.equal(key, `device:${FIRST_DEVICE_ID}`);
  });

  it('an_auth_request_without_a_cookie_is_keyed_by_device_fingerprint', () => {
    const req = credentialRequest({ userAgent: ANDROID_UA });

    const key = authDeviceRateLimitKey(req);

    assert.match(key, /^fp:203\.0\.113\.10:[0-9a-f]{32}$/);
  });

  it('a_login_is_limited_by_phone_and_network', () => {
    const req = credentialRequest({ body: { phoneNumber: PHONE } });

    const key = authAccountRateLimitKey(req);

    assert.equal(key, `phone:${PHONE}|ip:${HOME_IP}`);
  });

  it('a_restaurant_registration_is_limited_by_the_owner_phone_and_network', () => {
    const req = credentialRequest({ body: { owner: { phoneNumber: OTHER_PHONE } } });

    const key = authAccountRateLimitKey(req);

    assert.equal(key, `phone:${OTHER_PHONE}|ip:${HOME_IP}`);
  });

  it('a_phone_verification_is_limited_by_customer_and_network', () => {
    const req = credentialRequest({ body: { customerId: 4, otp: '123456' } });

    const key = authAccountRateLimitKey(req);

    assert.equal(key, `customer:4|ip:${HOME_IP}`);
  });

  it('a_refresh_is_limited_by_the_refresh_token_and_network', () => {
    const refreshToken = 'plain-refresh-token';
    const req = credentialRequest({ body: { refreshToken } });

    const key = authAccountRateLimitKey(req);

    assert.equal(key, `refresh:${hashRefreshToken(refreshToken)}|ip:${HOME_IP}`);
    assert.equal(key?.includes(refreshToken), false);
  });

  it('a_credential_request_without_an_account_has_no_account_bucket', () => {
    const req = credentialRequest({ body: {} });

    const key = authAccountRateLimitKey(req);

    assert.equal(key, undefined);
  });
});

describe('blocking repeated calls', () => {
  it('a_caller_who_passes_the_limit_receives_too_many_requests', async () => {
    const sut = createGeneralRateLimiter({ enabled: true, max: 1, windowMs: 60_000 });
    await deliver(sut, credentialRequest({ deviceId: FIRST_DEVICE_ID }));

    const result = await deliver(sut, credentialRequest({ deviceId: FIRST_DEVICE_ID }));

    assert.equal(result.nextCalled, false);
    assert.equal(result.statusCode, 429);
    assert.deepEqual(result.body, { success: false, message: 'Too many requests' });
    assert.match(String(result.headers.get('retry-after')), /^\d+$/);
    assert.equal(result.headers.get('ratelimit-limit'), '1');
  });

  it('two_signed_in_users_on_one_network_each_keep_their_own_budget', async () => {
    const sut = createGeneralRateLimiter({ enabled: true, max: 1, windowMs: 60_000 });
    const firstUser = credentialRequest({
      authorization: `Bearer ${signAccessToken({ userId: 9, role: RoleName.CUSTOMER })}`,
    });
    const secondUser = credentialRequest({
      authorization: `Bearer ${signAccessToken({ userId: 10, role: RoleName.CUSTOMER })}`,
    });

    const first = await deliver(sut, firstUser);
    const second = await deliver(sut, secondUser);

    assert.equal(first.nextCalled, true);
    assert.equal(second.nextCalled, true);
  });

  it('two_guest_devices_with_different_cookies_on_one_network_keep_separate_general_budgets', async () => {
    const sut = createGeneralRateLimiter({ enabled: true, max: 1, windowMs: 60_000 });
    await deliver(sut, credentialRequest({ ip: HOME_IP, deviceId: FIRST_DEVICE_ID }));

    const blockedFirst = await deliver(
      sut,
      credentialRequest({ ip: HOME_IP, deviceId: FIRST_DEVICE_ID }),
    );
    const allowedSecond = await deliver(
      sut,
      credentialRequest({ ip: HOME_IP, deviceId: SECOND_DEVICE_ID }),
    );

    assert.equal(blockedFirst.statusCode, 429);
    assert.equal(allowedSecond.nextCalled, true);
  });

  it('two_cookie_less_devices_with_different_signatures_on_one_network_keep_separate_general_budgets', async () => {
    const sut = createGeneralRateLimiter({ enabled: true, max: 1, windowMs: 60_000 });
    await deliver(sut, credentialRequest({ ip: HOME_IP, userAgent: IPHONE_UA }));

    const blockedIphone = await deliver(
      sut,
      credentialRequest({ ip: HOME_IP, userAgent: IPHONE_UA }),
    );
    const allowedAndroid = await deliver(
      sut,
      credentialRequest({ ip: HOME_IP, userAgent: ANDROID_UA }),
    );

    assert.equal(blockedIphone.statusCode, 429);
    assert.equal(allowedAndroid.nextCalled, true);
  });

  it('health_and_docs_endpoints_bypass_the_general_rate_limiter', async () => {
    const sut = createGeneralRateLimiters({
      device: { enabled: true, max: 1, windowMs: 60_000 },
      ip: { enabled: true, max: 1, windowMs: 60_000 },
    });

    const firstHealth = await deliverChain(
      sut,
      credentialRequest({ path: '/health', originalUrl: '/api/v1/health' }),
    );
    const secondHealth = await deliverChain(
      sut,
      credentialRequest({ path: '/health', originalUrl: '/api/v1/health' }),
    );
    const docs = await deliverChain(
      sut,
      credentialRequest({ path: '/docs.json', originalUrl: '/api/v1/docs.json' }),
    );

    assert.equal(firstHealth.nextCalled, true);
    assert.equal(secondHealth.nextCalled, true);
    assert.equal(docs.nextCalled, true);
  });

  it('rotating_user_agents_without_cookies_is_stopped_by_the_general_network_safety_limit', async () => {
    const sut = createGeneralRateLimiters({
      device: { enabled: true, max: 5, windowMs: 60_000 },
      ip: { enabled: true, max: 2, windowMs: 60_000 },
    });

    const first = await deliverChain(
      sut,
      credentialRequest({ ip: HOME_IP, userAgent: 'BotClient/1.0' }),
    );
    const second = await deliverChain(
      sut,
      credentialRequest({ ip: HOME_IP, userAgent: 'BotClient/2.0' }),
    );
    const third = await deliverChain(
      sut,
      credentialRequest({ ip: HOME_IP, userAgent: 'BotClient/3.0' }),
    );

    assert.equal(first.nextCalled, true);
    assert.equal(second.nextCalled, true);
    assert.equal(third.statusCode, 429);
    assert.deepEqual(third.body, { success: false, message: 'Too many requests' });
  });

  it('one_device_spamming_general_requests_does_not_exhaust_the_network_limit_for_another_device', async () => {
    const sut = createGeneralRateLimiters({
      device: { enabled: true, max: 1, windowMs: 60_000 },
      ip: { enabled: true, max: 2, windowMs: 60_000 },
    });

    await deliverChain(sut, credentialRequest({ ip: HOME_IP, deviceId: FIRST_DEVICE_ID }));
    const blockedFirst = await deliverChain(
      sut,
      credentialRequest({ ip: HOME_IP, deviceId: FIRST_DEVICE_ID }),
    );
    const blockedAgain = await deliverChain(
      sut,
      credentialRequest({ ip: HOME_IP, deviceId: FIRST_DEVICE_ID }),
    );
    const allowedSecond = await deliverChain(
      sut,
      credentialRequest({ ip: HOME_IP, deviceId: SECOND_DEVICE_ID }),
    );

    assert.equal(blockedFirst.statusCode, 429);
    assert.equal(blockedAgain.statusCode, 429);
    assert.equal(allowedSecond.nextCalled, true);
  });

  it('two_devices_on_one_network_keep_separate_auth_device_budgets', async () => {
    const sut = createAuthDeviceRateLimiter({ enabled: true, max: 1, windowMs: 60_000 });
    await deliver(sut, credentialRequest({ ip: HOME_IP, deviceId: FIRST_DEVICE_ID }));

    const blockedFirst = await deliver(
      sut,
      credentialRequest({ ip: HOME_IP, deviceId: FIRST_DEVICE_ID }),
    );
    const allowedSecond = await deliver(
      sut,
      credentialRequest({ ip: HOME_IP, deviceId: SECOND_DEVICE_ID }),
    );

    assert.equal(blockedFirst.statusCode, 429);
    assert.equal(allowedSecond.nextCalled, true);
  });

  it('one_device_spamming_auth_requests_does_not_exhaust_the_network_limit_for_another_device', async () => {
    const sut = createStrictAuthLimiters({
      device: { enabled: true, max: 1, windowMs: 60_000 },
      account: { enabled: true, max: 5, windowMs: 60_000 },
      ip: { enabled: true, max: 2, windowMs: 60_000 },
    });

    await deliverChain(
      sut,
      credentialRequest({ ip: HOME_IP, deviceId: FIRST_DEVICE_ID, body: { phoneNumber: PHONE } }),
    );
    const secondFromFirst = await deliverChain(
      sut,
      credentialRequest({ ip: HOME_IP, deviceId: FIRST_DEVICE_ID, body: { phoneNumber: PHONE } }),
    );
    const thirdFromFirst = await deliverChain(
      sut,
      credentialRequest({ ip: HOME_IP, deviceId: FIRST_DEVICE_ID, body: { phoneNumber: PHONE } }),
    );
    const firstFromSecond = await deliverChain(
      sut,
      credentialRequest({
        ip: HOME_IP,
        deviceId: SECOND_DEVICE_ID,
        body: { phoneNumber: OTHER_PHONE },
      }),
    );

    assert.equal(secondFromFirst.statusCode, 429);
    assert.equal(thirdFromFirst.statusCode, 429);
    assert.equal(firstFromSecond.nextCalled, true);
  });

  it('a_cookie_less_client_cannot_bypass_auth_limits_by_dropping_cookies', async () => {
    const sut = createAuthDeviceRateLimiter({ enabled: true, max: 1, windowMs: 60_000 });
    await deliver(sut, credentialRequest({ ip: HOME_IP, userAgent: IPHONE_UA }));

    const secondAttempt = await deliver(
      sut,
      credentialRequest({ ip: HOME_IP, userAgent: IPHONE_UA }),
    );

    assert.equal(secondAttempt.statusCode, 429);
    assert.deepEqual(secondAttempt.body, { success: false, message: 'Too many requests' });
  });

  it('two_phones_on_one_network_each_keep_their_own_login_budget', async () => {
    const sut = createAuthAccountRateLimiter({ enabled: true, max: 1, windowMs: 60_000 });

    const first = await deliver(sut, credentialRequest({ body: { phoneNumber: PHONE } }));
    const second = await deliver(sut, credentialRequest({ body: { phoneNumber: OTHER_PHONE } }));

    assert.equal(first.nextCalled, true);
    assert.equal(second.nextCalled, true);
  });

  it('the_same_phone_on_two_networks_keeps_a_budget_on_each_network', async () => {
    const sut = createAuthAccountRateLimiter({ enabled: true, max: 1, windowMs: 60_000 });

    const home = await deliver(sut, credentialRequest({ ip: HOME_IP, body: { phoneNumber: PHONE } }));
    const mobile = await deliver(
      sut,
      credentialRequest({ ip: MOBILE_IP, body: { phoneNumber: PHONE } }),
    );

    assert.equal(home.nextCalled, true);
    assert.equal(mobile.nextCalled, true);
  });

  it('the_same_phone_on_one_network_shares_one_login_budget', async () => {
    const sut = createAuthAccountRateLimiter({ enabled: true, max: 1, windowMs: 60_000 });
    await deliver(sut, credentialRequest({ body: { phoneNumber: PHONE } }));

    const result = await deliver(sut, credentialRequest({ body: { phoneNumber: PHONE } }));

    assert.equal(result.statusCode, 429);
    assert.deepEqual(result.body, { success: false, message: 'Too many requests' });
  });
});

type CredentialRequest = {
  ip?: string;
  authorization?: string;
  body?: unknown;
  cloudflareIp?: string;
  deviceId?: string;
  userAgent?: string;
  path?: string;
  originalUrl?: string;
};

function credentialRequest(parts: CredentialRequest = {}): Request {
  const headers: Record<string, string> = {};

  if (parts.authorization) {
    headers.authorization = parts.authorization;
  }

  if (parts.cloudflareIp) {
    headers['cf-connecting-ip'] = parts.cloudflareIp;
  }

  if (parts.userAgent) {
    headers['user-agent'] = parts.userAgent;
  }

  const ip = parts.ip ?? HOME_IP;
  const signedCookies: Record<string, unknown> = {};

  if (parts.deviceId) {
    signedCookies[DEVICE_ID_COOKIE_NAME] = parts.deviceId;
  }

  return {
    ip,
    headers,
    signedCookies,
    socket: { remoteAddress: ip },
    header(name: string) {
      return headers[name.toLowerCase()];
    },
    body: parts.body,
    path: parts.path ?? '/customers/login',
    originalUrl: parts.originalUrl ?? '/api/v1/customers/login',
  } as unknown as Request;
}

type Delivery = {
  nextCalled: boolean;
  statusCode?: number;
  body?: unknown;
  headers: Map<string, string | number | readonly string[]>;
};

async function deliver(limiter: RequestHandler, req: Request): Promise<Delivery> {
  const headers = new Map<string, string | number | readonly string[]>();
  const delivery: Delivery = { nextCalled: false, headers };
  const res = {
    locals: {},
    headersSent: false,
    status(code: number) {
      delivery.statusCode = code;
      return res;
    },
    send(body: unknown) {
      delivery.body = body;
      res.headersSent = true;
      return res;
    },
    setHeader(name: string, value: string | number | readonly string[]) {
      headers.set(name.toLowerCase(), value);
      return res;
    },
    getHeader(name: string) {
      return headers.get(name.toLowerCase());
    },
  };

  await limiter(req, res as unknown as Response, (() => {
    delivery.nextCalled = true;
  }) as NextFunction);

  return delivery;
}

async function deliverChain(limiters: RequestHandler[], req: Request): Promise<Delivery> {
  let lastDelivery: Delivery = { nextCalled: true, headers: new Map() };

  for (const limiter of limiters) {
    lastDelivery = await deliver(limiter, req);

    if (!lastDelivery.nextCalled) {
      return lastDelivery;
    }
  }

  return lastDelivery;
}
