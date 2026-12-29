import { createHash } from 'crypto';
import { Request } from 'express';
import { UAParser } from 'ua-parser-js';
import { readClientIp } from './client-ip';

const MAX_HEADER_LENGTH = 512;
const FINGERPRINT_DIGEST_LENGTH = 32;

const PARSED_HINT_HEADERS = [
  'user-agent',
  'sec-ch-ua',
  'sec-ch-ua-mobile',
  'sec-ch-ua-platform',
  'sec-ch-ua-platform-version',
  'sec-ch-ua-model',
  'sec-ch-ua-arch',
  'sec-ch-ua-bitness',
  'sec-ch-ua-full-version-list',
] as const;

export const buildDeviceFingerprint = (req: Request, trustProxy?: false | number): string => {
  const clientIp = readClientIp(req, trustProxy);
  const signature = computeDeviceSignature(req);

  return `fp:${clientIp}:${signature}`;
};

function computeDeviceSignature(req: Request): string {
  const hintHeaders = collectBoundedHeaders(req);
  const parsed = parseUserAgentWithHints(hintHeaders);
  const rawUserAgent = readBoundedHeader(req, 'user-agent')?.toLowerCase() ?? '';
  const acceptLanguage = readBoundedHeader(req, 'accept-language')?.toLowerCase() ?? '';

  const parts = [
    parsed.browser.name ?? '',
    parsed.browser.major ?? '',
    parsed.engine.name ?? '',
    parsed.os.name ?? '',
    parsed.os.version ?? '',
    parsed.device.vendor ?? '',
    parsed.device.model ?? '',
    parsed.device.type ?? '',
    parsed.cpu.architecture ?? '',
    rawUserAgent,
    acceptLanguage,
  ];

  return createHash('sha256')
    .update(parts.join('|'))
    .digest('hex')
    .slice(0, FINGERPRINT_DIGEST_LENGTH);
}

function parseUserAgentWithHints(headers: Record<string, string>): UAParser.IResult {
  const initial = UAParser(headers);
  const withHints = initial.withClientHints();

  if (isSyncParseResult(withHints)) {
    return withHints;
  }

  return initial;
}

function isSyncParseResult(
  value: UAParser.IResult | PromiseLike<UAParser.IResult>,
): value is UAParser.IResult {
  return 'browser' in value && 'os' in value && 'device' in value;
}

function collectBoundedHeaders(req: Request): Record<string, string> {
  const collected: Record<string, string> = {};

  for (const name of PARSED_HINT_HEADERS) {
    const value = readBoundedHeader(req, name);

    if (value) {
      collected[name] = value;
    }
  }

  return collected;
}

function readBoundedHeader(req: Request, name: string): string | undefined {
  const raw = req.headers?.[name];
  const candidate = Array.isArray(raw) ? raw[0] : raw;

  if (typeof candidate !== 'string') {
    return undefined;
  }

  const trimmed = candidate.trim();

  if (trimmed.length === 0) {
    return undefined;
  }

  return trimmed.slice(0, MAX_HEADER_LENGTH);
}

