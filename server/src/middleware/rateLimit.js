import rateLimit from 'express-rate-limit';
import { config } from '../config.js';

export function buildRateLimiters(overrides = {}) {
  const windowMs = overrides.windowMs ?? config.rateLimitWindowMs;

  const apiLimiter = rateLimit({
    windowMs,
    max: overrides.apiMax ?? config.rateLimitApiMax,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many requests. Please slow down and retry shortly.', code: 'RATE_LIMITED' },
  });

  const planLimiter = rateLimit({
    windowMs,
    max: overrides.planMax ?? config.rateLimitPlanMax,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Route planning rate limit exceeded. Please wait a minute.', code: 'RATE_LIMITED' },
  });

  const authLimiter = rateLimit({
    windowMs: overrides.authWindowMs ?? 15 * 60_000,
    max: overrides.authMax ?? config.rateLimitAuthMax,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many login attempts. Please try again later.', code: 'RATE_LIMITED' },
  });

  return { apiLimiter, planLimiter, authLimiter };
}
