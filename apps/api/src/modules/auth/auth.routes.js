import { Router } from 'express';
import { ok } from '../../common/api-response.js';
import { env, isProduction } from '../../config/env.js';
import { authenticate, currentAuth, extractBearerToken } from '../../middlewares/auth.js';
import { authRateLimiter } from '../../middlewares/rate-limit.js';
import { validateBody } from '../../middlewares/validate.js';
import * as userService from '../users/user.service.js';
import { changePasswordSchema, introspectSchema, loginSchema, registerSchema } from './auth.schemas.js';
import * as authService from './auth.service.js';

export const REFRESH_COOKIE = 'np_refresh';

/**
 * Refresh token nằm trong cookie:
 * - httpOnly: JavaScript (kể cả mã XSS) không đọc được
 * - sameSite=strict: trình duyệt không gửi cookie từ trang web khác -> chống CSRF
 * - path=/auth: cookie chỉ được gửi tới các API /auth/*
 */
const cookieOptions = () => ({
  httpOnly: true,
  secure: isProduction,
  sameSite: 'strict',
  path: '/auth',
});

function setRefreshCookie(res, refreshToken) {
  res.cookie(REFRESH_COOKIE, refreshToken, {
    ...cookieOptions(),
    maxAge: env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
  });
}

function clearRefreshCookie(res) {
  res.clearCookie(REFRESH_COOKIE, cookieOptions());
}

function readRefreshCookie(req) {
  const value = req.cookies?.[REFRESH_COOKIE];
  return typeof value === 'string' && value ? value : undefined;
}

const userAgentOf = (req) => req.get('user-agent') ?? null;

export const authRouter = Router();

authRouter.post('/register', authRateLimiter, validateBody(registerSchema), async (req, res) => {
  res.json(ok(await userService.registerUser(req.body)));
});

// Giữ nguyên đường dẫn /auth/token và dạng phản hồi { token, authenticated } để frontend cũ chạy được
authRouter.post('/token', authRateLimiter, validateBody(loginSchema), async (req, res) => {
  const { email, password } = req.body;
  const { token, refreshToken } = await authService.login(email, password, userAgentOf(req));
  setRefreshCookie(res, refreshToken);
  res.json(ok({ token, authenticated: true }));
});

authRouter.post('/refresh', authRateLimiter, async (req, res) => {
  try {
    const { token, refreshToken } = await authService.refresh(readRefreshCookie(req), userAgentOf(req));
    setRefreshCookie(res, refreshToken);
    res.json(ok({ token, authenticated: true }));
  } catch (err) {
    clearRefreshCookie(res);
    throw err;
  }
});

authRouter.post('/introspect', validateBody(introspectSchema), async (req, res) => {
  res.json(ok({ valid: await authService.introspect(req.body.token) }));
});

// Nhận access token từ header Authorization, hoặc từ body { token } như bản Java
authRouter.post('/logout', async (req, res) => {
  const bodyToken = typeof req.body?.token === 'string' ? req.body.token : undefined;
  await authService.logout(extractBearerToken(req) ?? bodyToken, readRefreshCookie(req));
  clearRefreshCookie(res);
  res.json(ok());
});

authRouter.post('/change-password', authenticate, validateBody(changePasswordSchema), async (req, res) => {
  await userService.changePassword(currentAuth(req).userId, req.body);
  clearRefreshCookie(res);
  res.json(ok());
});
