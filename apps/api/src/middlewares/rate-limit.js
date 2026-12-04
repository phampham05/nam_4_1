import { rateLimit } from 'express-rate-limit';
import { AppError } from '../common/errors/app-error.js';
import { env, isTest } from '../config/env.js';

/** Tạo bộ giới hạn số request theo IP, vượt quá -> 429 (code 1429) */
export function createRateLimiter({ windowMs, limit }) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (req, res, next) => next(new AppError('TOO_MANY_REQUESTS')),
  });
}

/** Chống dò mật khẩu (brute force) cho đăng nhập / đăng ký / refresh */
export const authRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  limit: isTest ? 10_000 : env.AUTH_RATE_LIMIT_MAX,
});
