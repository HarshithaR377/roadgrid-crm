import 'dotenv/config'; // limits are read at import time, before server.ts calls dotenv.config()
import rateLimit from 'express-rate-limit';

/**
 * Brute-force protection for the auth endpoints (per client IP, in memory — fine for one server;
 * use a shared store such as Redis if the API runs on several instances).
 * Behind a reverse proxy, set TRUST_PROXY so the real client IP is used (see .env.example).
 */

const envInt = (name: string, fallback: number) => Math.max(1, Number(process.env[name]) || fallback);
const WINDOW_MS = envInt('AUTH_RATE_LIMIT_WINDOW_MINUTES', 15) * 60_000;

function limiter(max: number, message: string, skipSuccessfulRequests = false) {
  return rateLimit({
    windowMs: WINDOW_MS,
    limit: max,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skipSuccessfulRequests,
    // Same { error } shape as every other API error.
    handler: (_req, res, _next, options) => res.status(options.statusCode).json({ error: message }),
  });
}

/** Failed logins only (successful ones don't count), default 10 per 15 minutes. */
export const loginLimiter = limiter(
  envInt('LOGIN_RATE_LIMIT_MAX', 10),
  'Too many failed sign-in attempts. Please wait a few minutes and try again.',
  true,
);

/** Reset-link requests, default 5 per 15 minutes. */
export const forgotPasswordLimiter = limiter(
  envInt('FORGOT_PASSWORD_RATE_LIMIT_MAX', 5),
  'Too many password reset requests. Please wait a few minutes and try again.',
);

/** Reset submissions and password changes (guessing tokens / current passwords), default 10 per 15 minutes. */
export const passwordChangeLimiter = limiter(
  envInt('PASSWORD_CHANGE_RATE_LIMIT_MAX', 10),
  'Too many attempts. Please wait a few minutes and try again.',
  true,
);
