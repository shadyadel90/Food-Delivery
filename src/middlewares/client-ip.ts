import { isIP } from 'net';
import { Request } from 'express';
import { ipKeyGenerator } from 'express-rate-limit';
import { env } from '../config';

const CLOUDFLARE_CLIENT_IP_HEADER = 'cf-connecting-ip';

export const readClientIp = (req: Request, trustProxy: false | number = env.trustProxy): string => {
  const cloudflareIp = readCloudflareClientIp(req, trustProxy);

  if (cloudflareIp) {
    return ipKeyGenerator(cloudflareIp);
  }

  return ipKeyGenerator(readSocketIp(req));
};

function readCloudflareClientIp(req: Request, trustProxy: false | number): string | undefined {
  if (trustProxy === false) {
    return undefined;
  }

  const header = req.headers[CLOUDFLARE_CLIENT_IP_HEADER];
  const candidate = firstHeaderValue(header)?.trim();

  if (!candidate || !isIP(candidate)) {
    return undefined;
  }

  return candidate;
}

function readSocketIp(req: Request): string {
  const ip = req.ip ?? req.socket?.remoteAddress;

  if (typeof ip === 'string' && isIP(ip)) {
    return ip;
  }

  return '0.0.0.0';
}

function firstHeaderValue(value: string | string[] | undefined): string | undefined {
  if (typeof value === 'string') {
    return value;
  }

  return value?.[0];
}
