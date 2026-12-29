import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, describe, it } from 'node:test';
import cookieParser from 'cookie-parser';
import express from 'express';
import {
  createGeneralRateLimiters,
  createStrictAuthLimiters,
  deviceIdentityMiddleware,
} from '../../src/middlewares';
import { DEVICE_ID_COOKIE_NAME } from '../../src/middlewares/device-identity.middleware';

const TEST_DEVICE_SECRET = 'integration_device_secret_must_be_32_chars';
const SAME_BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36';
const MOBILE_IOS_UA = 'FoodDeliveryApp/2.1 (iOS 18.2; iPhone16,2)';
const MOBILE_ANDROID_UA = 'FoodDeliveryApp/2.1 (Android 15; Pixel 9)';

let server: Server;
let baseUrl: string;

before(async () => {
  const app = express();
  app.use(express.json());
  app.use(cookieParser(TEST_DEVICE_SECRET));
  app.use(
    '/api/v1',
    deviceIdentityMiddleware,
    ...createGeneralRateLimiters({
      device: { enabled: true, max: 4, windowMs: 60_000 },
      ip: { enabled: true, max: 100, windowMs: 60_000 },
    }),
  );

  app.get('/api/v1/health', (_req, res) => {
    res.status(200).json({ success: true });
  });

  app.get('/api/v1/restaurants/search', (_req, res) => {
    res.status(200).json({ success: true });
  });

  app.post(
    '/api/v1/customers/login',
    ...createStrictAuthLimiters({
      device: { enabled: true, max: 2, windowMs: 60_000 },
      account: { enabled: true, max: 5, windowMs: 60_000 },
      ip: { enabled: true, max: 50, windowMs: 60_000 },
    }),
    (_req, res) => {
      res.status(200).json({ success: true });
    },
  );

  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });

  const { port } = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${port}/api/v1`;
});

after(async () => {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
});

describe('device-scoped rate limiting over HTTP', () => {
  it('two_browsers_with_identical_user_agents_on_the_same_network_keep_separate_general_budgets', async () => {
    const firstDeviceCookie = await obtainSignedDeviceCookie('/health', SAME_BROWSER_UA);
    const secondDeviceCookie = await obtainSignedDeviceCookie('/health', SAME_BROWSER_UA);

    for (let attempt = 0; attempt < 4; attempt += 1) {
      await sendGet('/restaurants/search', { cookie: firstDeviceCookie, userAgent: SAME_BROWSER_UA });
    }

    const blockedFirst = await sendGet('/restaurants/search', {
      cookie: firstDeviceCookie,
      userAgent: SAME_BROWSER_UA,
    });
    const allowedSecond = await sendGet('/restaurants/search', {
      cookie: secondDeviceCookie,
      userAgent: SAME_BROWSER_UA,
    });

    assert.equal(blockedFirst.status, 429);
    assert.deepEqual(blockedFirst.body, { success: false, message: 'Too many requests' });
    assert.equal(allowedSecond.status, 200);
  });

  it('health_requests_remain_available_after_a_device_exhausts_its_general_budget', async () => {
    const deviceCookie = await obtainSignedDeviceCookie('/health', SAME_BROWSER_UA);

    for (let attempt = 0; attempt < 4; attempt += 1) {
      await sendGet('/restaurants/search', { cookie: deviceCookie, userAgent: SAME_BROWSER_UA });
    }

    const blockedSearch = await sendGet('/restaurants/search', {
      cookie: deviceCookie,
      userAgent: SAME_BROWSER_UA,
    });
    const health = await sendGet('/health', { cookie: deviceCookie, userAgent: SAME_BROWSER_UA });

    assert.equal(blockedSearch.status, 429);
    assert.equal(health.status, 200);
  });

  it('two_devices_on_the_same_network_keep_separate_sensitive_auth_budgets', async () => {
    const firstDeviceCookie = await obtainSignedDeviceCookie('/health', SAME_BROWSER_UA);
    const secondDeviceCookie = await obtainSignedDeviceCookie('/health', SAME_BROWSER_UA);

    await sendLogin({
      cookie: firstDeviceCookie,
      userAgent: SAME_BROWSER_UA,
      phoneNumber: '+970599100001',
    });
    await sendLogin({
      cookie: firstDeviceCookie,
      userAgent: SAME_BROWSER_UA,
      phoneNumber: '+970599100001',
    });
    const blockedFirstLogin = await sendLogin({
      cookie: firstDeviceCookie,
      userAgent: SAME_BROWSER_UA,
      phoneNumber: '+970599100001',
    });
    const allowedFirstGeneral = await sendGet('/restaurants/search', {
      cookie: firstDeviceCookie,
      userAgent: SAME_BROWSER_UA,
    });
    const allowedSecondLogin = await sendLogin({
      cookie: secondDeviceCookie,
      userAgent: SAME_BROWSER_UA,
      phoneNumber: '+970599100002',
    });

    assert.equal(blockedFirstLogin.status, 429);
    assert.equal(allowedFirstGeneral.status, 200);
    assert.equal(allowedSecondLogin.status, 200);
  });

  it('two_cookie_less_mobile_devices_on_the_same_network_keep_separate_auth_budgets', async () => {
    await sendLogin({ userAgent: MOBILE_IOS_UA, phoneNumber: '+970599200001' });
    await sendLogin({ userAgent: MOBILE_IOS_UA, phoneNumber: '+970599200001' });

    const blockedIos = await sendLogin({ userAgent: MOBILE_IOS_UA, phoneNumber: '+970599200001' });
    const allowedAndroid = await sendLogin({
      userAgent: MOBILE_ANDROID_UA,
      phoneNumber: '+970599200002',
    });

    assert.equal(blockedIos.status, 429);
    assert.equal(allowedAndroid.status, 200);
  });

  it('a_forged_device_cookie_cannot_bypass_the_passive_fingerprint_limit', async () => {
    const scriptUa = 'CustomBot/1.0';
    await sendLogin({
      cookie: `${DEVICE_ID_COOKIE_NAME}=s%3A11111111-1111-4111-8111-111111111111.forgedsig`,
      userAgent: scriptUa,
      phoneNumber: '+970599300001',
    });
    await sendLogin({
      cookie: `${DEVICE_ID_COOKIE_NAME}=s%3A22222222-2222-4222-8222-222222222222.forgedsig`,
      userAgent: scriptUa,
      phoneNumber: '+970599300002',
    });

    const thirdAttempt = await sendLogin({
      cookie: `${DEVICE_ID_COOKIE_NAME}=s%3A33333333-3333-4333-8333-333333333333.forgedsig`,
      userAgent: scriptUa,
      phoneNumber: '+970599300003',
    });

    assert.equal(thirdAttempt.status, 429);
  });

  it('dropping_cookies_and_rotating_user_agents_is_blocked_by_the_general_ip_safety_net', async () => {
    const isolatedApp = express();
    isolatedApp.use(cookieParser(TEST_DEVICE_SECRET));
    isolatedApp.use(
      '/api/v1',
      deviceIdentityMiddleware,
      ...createGeneralRateLimiters({
        device: { enabled: true, max: 5, windowMs: 60_000 },
        ip: { enabled: true, max: 3, windowMs: 60_000 },
      }),
    );
    isolatedApp.get('/api/v1/restaurants/search', (_req, res) => {
      res.status(200).json({ success: true });
    });

    const isolatedServer = await new Promise<Server>((resolve) => {
      const listening = isolatedApp.listen(0, '127.0.0.1', () => resolve(listening));
    });

    try {
      const { port } = isolatedServer.address() as AddressInfo;
      const url = `http://127.0.0.1:${port}/api/v1/restaurants/search`;

      const first = await fetch(url, { headers: { 'user-agent': 'RotatingBot/1.0' } });
      const second = await fetch(url, { headers: { 'user-agent': 'RotatingBot/2.0' } });
      const third = await fetch(url, { headers: { 'user-agent': 'RotatingBot/3.0' } });
      const fourth = await fetch(url, { headers: { 'user-agent': 'RotatingBot/4.0' } });

      assert.equal(first.status, 200);
      assert.equal(second.status, 200);
      assert.equal(third.status, 200);
      assert.equal(fourth.status, 429);
    } finally {
      isolatedServer.closeAllConnections();
      await new Promise((resolve) => isolatedServer.close(resolve));
    }
  });
});

async function obtainSignedDeviceCookie(path: string, userAgent: string): Promise<string> {
  const response = await fetch(`${baseUrl}${path}`, {
    headers: { 'user-agent': userAgent },
  });
  const setCookie = response.headers.get('set-cookie');

  assert.ok(setCookie, 'Expected server to set a signed device cookie');

  return setCookie.split(';')[0];
}

async function sendGet(path: string, options: { cookie?: string; userAgent?: string } = {}) {
  const headers: Record<string, string> = {};

  if (options.cookie) {
    headers.cookie = options.cookie;
  }

  if (options.userAgent) {
    headers['user-agent'] = options.userAgent;
  }

  const response = await fetch(`${baseUrl}${path}`, { headers });

  return { status: response.status, body: await response.json() };
}

async function sendLogin(options: {
  cookie?: string;
  userAgent?: string;
  phoneNumber: string;
}) {
  const headers: Record<string, string> = { 'content-type': 'application/json' };

  if (options.cookie) {
    headers.cookie = options.cookie;
  }

  if (options.userAgent) {
    headers['user-agent'] = options.userAgent;
  }

  const response = await fetch(`${baseUrl}/customers/login`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ phoneNumber: options.phoneNumber, password: 'secret' }),
  });

  return { status: response.status, body: await response.json() };
}
