import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { CookieOptions, NextFunction, Request, Response } from 'express';
import { buildDeviceFingerprint } from '../../src/middlewares/device-fingerprint';
import {
  DEVICE_ID_COOKIE_NAME,
  deviceIdentityMiddleware,
  readVerifiedDeviceId,
} from '../../src/middlewares/device-identity.middleware';

const SHARED_NETWORK_IP = '203.0.113.10';
const SECOND_NETWORK_IP = '203.0.113.20';
const VALID_DEVICE_ID = '11111111-1111-4111-8111-111111111111';
const IPHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1';
const ANDROID_UA =
  'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36';

describe('device identity cookie middleware', () => {
  it('a_first_time_visitor_receives_a_signed_http_only_device_cookie', () => {
    const req = createRequest();
    const { res, cookies, isNextCalled } = createResponse();

    deviceIdentityMiddleware(req, res, isNextCalled.mark);

    assert.equal(isNextCalled.value(), true);
    assert.equal(cookies.length, 1);
    assert.equal(cookies[0].name, DEVICE_ID_COOKIE_NAME);
    assert.match(
      cookies[0].value,
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
    assert.equal(cookies[0].options.signed, true);
    assert.equal(cookies[0].options.httpOnly, true);
    assert.equal(cookies[0].options.sameSite, 'lax');
    assert.equal(cookies[0].options.path, '/');
  });

  it('a_first_time_visitor_is_not_trusted_as_a_verified_device_on_that_same_request', () => {
    const req = createRequest();
    const { res, isNextCalled } = createResponse();

    deviceIdentityMiddleware(req, res, isNextCalled.mark);

    assert.equal(readVerifiedDeviceId(req, res), undefined);
  });

  it('a_returning_device_with_a_valid_signed_cookie_keeps_its_identity_without_reissuing', () => {
    const req = createRequest({ signedCookies: { [DEVICE_ID_COOKIE_NAME]: VALID_DEVICE_ID } });
    const { res, cookies, isNextCalled } = createResponse();

    deviceIdentityMiddleware(req, res, isNextCalled.mark);

    assert.equal(isNextCalled.value(), true);
    assert.equal(cookies.length, 0);
    assert.equal(readVerifiedDeviceId(req, res), VALID_DEVICE_ID);
  });

  it('a_tampered_device_cookie_is_rejected_and_replaced', () => {
    const req = createRequest({ signedCookies: { [DEVICE_ID_COOKIE_NAME]: false } });
    const { res, cookies, isNextCalled } = createResponse();

    deviceIdentityMiddleware(req, res, isNextCalled.mark);

    assert.equal(isNextCalled.value(), true);
    assert.equal(cookies.length, 1);
    assert.equal(readVerifiedDeviceId(req, res), undefined);
  });

  it('a_malformed_signed_device_cookie_is_rejected_and_replaced', () => {
    const req = createRequest({ signedCookies: { [DEVICE_ID_COOKIE_NAME]: 'not-a-uuid' } });
    const { res, cookies, isNextCalled } = createResponse();

    deviceIdentityMiddleware(req, res, isNextCalled.mark);

    assert.equal(isNextCalled.value(), true);
    assert.equal(cookies.length, 1);
    assert.equal(readVerifiedDeviceId(req, res), undefined);
  });
});

describe('passive device fingerprint', () => {
  it('two_different_devices_on_the_same_network_produce_different_fingerprints', () => {
    const iphoneReq = createRequest({
      ip: SHARED_NETWORK_IP,
      headers: { 'user-agent': IPHONE_UA, 'accept-language': 'en-US' },
    });
    const androidReq = createRequest({
      ip: SHARED_NETWORK_IP,
      headers: { 'user-agent': ANDROID_UA, 'accept-language': 'en-US' },
    });

    const iphoneFingerprint = buildDeviceFingerprint(iphoneReq, false);
    const androidFingerprint = buildDeviceFingerprint(androidReq, false);

    assert.match(iphoneFingerprint, /^fp:203\.0\.113\.10:[0-9a-f]{32}$/);
    assert.match(androidFingerprint, /^fp:203\.0\.113\.10:[0-9a-f]{32}$/);
    assert.notEqual(iphoneFingerprint, androidFingerprint);
  });

  it('two_android_devices_with_different_client_hints_produce_different_fingerprints', () => {
    const pixelReq = createRequest({
      ip: SHARED_NETWORK_IP,
      headers: {
        'user-agent': ANDROID_UA,
        'sec-ch-ua-model': '"Pixel 9"',
        'sec-ch-ua-platform': '"Android"',
        'sec-ch-ua-platform-version': '"15.0.0"',
      },
    });
    const samsungReq = createRequest({
      ip: SHARED_NETWORK_IP,
      headers: {
        'user-agent': ANDROID_UA,
        'sec-ch-ua-model': '"SM-S928B"',
        'sec-ch-ua-platform': '"Android"',
        'sec-ch-ua-platform-version': '"14.0.0"',
      },
    });

    const pixelFingerprint = buildDeviceFingerprint(pixelReq, false);
    const samsungFingerprint = buildDeviceFingerprint(samsungReq, false);

    assert.notEqual(pixelFingerprint, samsungFingerprint);
  });

  it('repeated_cookie_less_requests_from_one_device_produce_the_same_fingerprint', () => {
    const firstReq = createRequest({
      ip: SHARED_NETWORK_IP,
      headers: { 'user-agent': IPHONE_UA, 'accept-language': 'ar-PS,en;q=0.9' },
    });
    const secondReq = createRequest({
      ip: SHARED_NETWORK_IP,
      headers: { 'user-agent': IPHONE_UA, 'accept-language': 'ar-PS,en;q=0.9' },
    });

    const first = buildDeviceFingerprint(firstReq, false);
    const second = buildDeviceFingerprint(secondReq, false);

    assert.equal(first, second);
  });

  it('the_same_device_on_two_networks_produces_different_fingerprints', () => {
    const homeReq = createRequest({
      ip: SHARED_NETWORK_IP,
      headers: { 'user-agent': IPHONE_UA },
    });
    const mobileReq = createRequest({
      ip: SECOND_NETWORK_IP,
      headers: { 'user-agent': IPHONE_UA },
    });

    const home = buildDeviceFingerprint(homeReq, false);
    const mobile = buildDeviceFingerprint(mobileReq, false);

    assert.notEqual(home, mobile);
  });
});

type RequestParts = {
  ip?: string;
  headers?: Record<string, string>;
  signedCookies?: Record<string, unknown>;
};

function createRequest(parts: RequestParts = {}): Request {
  const ip = parts.ip ?? SHARED_NETWORK_IP;
  const headers = parts.headers ?? {};

  return {
    ip,
    headers,
    signedCookies: parts.signedCookies ?? {},
    socket: { remoteAddress: ip },
    header(name: string) {
      return headers[name.toLowerCase()];
    },
  } as unknown as Request;
}

type CookieRecord = {
  name: string;
  value: string;
  options: CookieOptions;
};

function createResponse() {
  const cookies: CookieRecord[] = [];
  let nextCalled = false;

  const res = {
    locals: {} as Record<string, unknown>,
    cookie(name: string, value: string, options: CookieOptions) {
      cookies.push({ name, value, options });
      return res;
    },
  } as unknown as Response;

  const isNextCalled = {
    mark: (() => {
      nextCalled = true;
    }) as NextFunction,
    value: () => nextCalled,
  };

  return { res, cookies, isNextCalled };
}

