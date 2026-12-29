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
export const ADMIN_REFRESH_COOKIE = 'np_admin_refresh';

/**
 * Refresh token nằm trong cookie:
 * - httpOnly: JavaScript (kể cả mã XSS) không đọc được
 * - sameSite=strict: trình duyệt không gửi cookie từ trang web khác -> chống CSRF
 * - path: cookie chỉ được gửi tới đúng nhóm API đăng nhập
 *
 * Hai phiên TÁCH RIÊNG trên cùng 1 web (Giai đoạn 7A):
 * - khách hàng : cookie np_refresh       (path /auth)       <- /auth/token, /auth/refresh, /auth/logout
 * - quản trị   : cookie np_admin_refresh (path /auth/admin) <- /auth/admin/token, /auth/admin/refresh, /auth/admin/logout
 * -> mở tab khách và tab quản trị cùng lúc; đăng xuất bên này không ảnh hưởng bên kia.
 */
const SESSIONS = {
  shop: { name: REFRESH_COOKIE, path: '/auth' },
  admin: { name: ADMIN_REFRESH_COOKIE, path: '/auth/admin' },
};

const cookieOptions = (area) => ({
  httpOnly: true,
  secure: isProduction,
  sameSite: 'strict',
  path: SESSIONS[area].path,
});

function setRefreshCookie(res, refreshToken, area = 'shop') {
  res.cookie(SESSIONS[area].name, refreshToken, {
    ...cookieOptions(area),
    maxAge: env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
  });
}

function clearRefreshCookie(res, area = 'shop') {
  res.clearCookie(SESSIONS[area].name, cookieOptions(area));
}

function readRefreshCookie(req, area = 'shop') {
  const value = req.cookies?.[SESSIONS[area].name];
  return typeof value === 'string' && value ? value : undefined;
}

const userAgentOf = (req) => req.get('user-agent') ?? null;

export const authRouter = Router();

authRouter.post('/register', authRateLimiter, validateBody(registerSchema), async (req, res) => {
  res.json(ok(await userService.registerUser(req.body)));
});

// Giữ nguyên đường dẫn /auth/token và dạng phản hồi { token, authenticated } để frontend cũ chạy được
authRouter.post('/token', authRateLimiter, validateBody(loginSchema), async (req, res) => {
  const { email, password, area } = req.body;
  const { token, refreshToken } = await authService.login(email, password, userAgentOf(req), { area });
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
  clearRefreshCookie(res, 'admin');
  res.json(ok());
});

// ===================== Khu QUẢN TRỊ: phiên riêng, chỉ nhân viên (ADMIN / STAFF) =====================

authRouter.post('/admin/token', authRateLimiter, validateBody(loginSchema), async (req, res) => {
  const { email, password } = req.body;
  const { token, refreshToken } = await authService.login(email, password, userAgentOf(req), { area: 'admin' });
  setRefreshCookie(res, refreshToken, 'admin');
  res.json(ok({ token, authenticated: true }));
});

authRouter.post('/admin/refresh', authRateLimiter, async (req, res) => {
  try {
    const { token, refreshToken } = await authService.refresh(readRefreshCookie(req, 'admin'), userAgentOf(req), { area: 'admin' });
    setRefreshCookie(res, refreshToken, 'admin');
    res.json(ok({ token, authenticated: true }));
  } catch (err) {
    clearRefreshCookie(res, 'admin');
    throw err;
  }
});

authRouter.post('/admin/logout', async (req, res) => {
  await authService.logout(extractBearerToken(req), readRefreshCookie(req, 'admin'));
  clearRefreshCookie(res, 'admin');
  res.json(ok());
});
