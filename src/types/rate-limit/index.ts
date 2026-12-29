export type RateLimitOverrides = {
  windowMs?: number;
  max?: number;
  enabled?: boolean;
};

export type RateLimitSettings = {
  windowMs: number;
  max: number;
  enabled: boolean;
};

export type GeneralRateLimitOverrides = {
  device?: RateLimitOverrides;
  ip?: RateLimitOverrides;
};

export type StrictAuthRateLimitOverrides = {
  device?: RateLimitOverrides;
  account?: RateLimitOverrides;
  ip?: RateLimitOverrides;
};
