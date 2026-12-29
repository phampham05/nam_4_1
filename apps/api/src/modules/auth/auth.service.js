import crypto from 'node:crypto';
import { AppError } from '../../common/errors/app-error.js';
import { DUMMY_PASSWORD_HASH, verifyPassword } from '../../common/password.js';
import { pool, withTransaction } from '../../config/database.js';
import { env } from '../../config/env.js';
import { findUserByEmail, findUserById, loadRolesForUsers } from '../users/user.repository.js';
import {
  invalidateToken,
  isTokenInvalidated,
  purgeExpiredInvalidatedTokens,
} from './invalidated-token.repository.js';
import {
  findRefreshTokenByHash,
  insertRefreshToken,
  revokeAllRefreshTokensOfUser,
  revokeRefreshToken,
} from './refresh-token.repository.js';
import {
  buildScope,
  decodeAccessTokenIgnoringExpiry,
  generateRefreshToken,
  hashToken,
  signAccessToken,
  verifyAccessToken,
} from './token.service.js';

function assertActive(user) {
  if (user.status === 'DISABLED') throw new AppError('ACCOUNT_DISABLED');
}

/** Nhân viên = có vai trò ADMIN hoặc STAFF */
export const isStaffRoles = (roles) => roles.some((role) => role.name === 'ADMIN' || role.name === 'STAFF');
const isStaffUser = async (db, userId) => isStaffRoles((await loadRolesForUsers(db, [userId])).get(userId) ?? []);

/**
 * Hai khu đăng nhập trên cùng 1 web (Giai đoạn 7A):
 * - 'admin': chỉ nhân viên (ADMIN / STAFF) - khách bị từ chối
 * - 'shop' : chỉ khách hàng - tài khoản nhân viên phải dùng trang đăng nhập quản trị
 * - undefined: không kiểm tra (giữ tương thích Swagger / test cũ)
 */
async function assertArea(db, user, area) {
  if (!area) return;
  const staff = await isStaffUser(db, user.id);
  if (area === 'admin' && !staff) throw new AppError('ADMIN_ACCOUNT_REQUIRED');
  if (area === 'shop' && staff) throw new AppError('STAFF_USE_ADMIN_LOGIN');
}

/**
 * Tạo cặp token:
 * - token: access token (JWT) -> trả trong body như bản Java: { token, authenticated }
 * - refreshToken: chỉ đặt trong cookie httpOnly, KHÔNG trả trong body
 * Khi refresh: thu hồi token cũ và ghi lại token nào đã thay thế nó.
 */
async function issueTokens(db, user, userAgent, replacesTokenId) {
  const roles = (await loadRolesForUsers(db, [user.id])).get(user.id) ?? [];
  const { token } = signAccessToken(user.email, buildScope(roles));

  const refresh = generateRefreshToken();
  const refreshId = crypto.randomUUID();
  await insertRefreshToken(db, {
    id: refreshId,
    userId: user.id,
    tokenHash: refresh.hash,
    expiresAt: new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000),
    userAgent: userAgent?.slice(0, 255) ?? null,
  });
  if (replacesTokenId) await revokeRefreshToken(db, replacesTokenId, refreshId);

  return { token, refreshToken: refresh.raw };
}

/**
 * Đăng nhập. Email không tồn tại và sai mật khẩu trả CÙNG một lỗi (1006)
 * -> chống dò tìm email đã đăng ký (bản Java trả 2 lỗi khác nhau).
 */
export async function login(email, password, userAgent, { area } = {}) {
  const user = await findUserByEmail(pool, email);
  const passwordOk = await verifyPassword(password, user?.password ?? DUMMY_PASSWORD_HASH);
  if (!user || !passwordOk) throw new AppError('UNAUTHENTICATED');

  assertActive(user);
  await assertArea(pool, user, area); // chỉ kiểm tra SAU khi đúng mật khẩu -> không lộ thông tin tài khoản
  return issueTokens(pool, user, userAgent);
}

/**
 * Xoay vòng refresh token (rotation): mỗi refresh token chỉ dùng được 1 lần.
 * Nếu token ĐÃ BỊ THU HỒI lại được gửi lên -> nghi bị đánh cắp -> thu hồi toàn bộ token của user.
 * (Lỗi được ném SAU khi transaction commit để việc thu hồi không bị rollback.)
 */
export async function refresh(rawToken, userAgent, { area } = {}) {
  if (!rawToken) throw new AppError('UNAUTHENTICATED');

  const outcome = await withTransaction(async (conn) => {
    const stored = await findRefreshTokenByHash(conn, hashToken(rawToken), true);
    if (!stored) return { ok: false, reason: 'UNAUTHENTICATED' };

    if (stored.revoked_at) {
      await revokeAllRefreshTokensOfUser(conn, stored.user_id);
      return { ok: false, reason: 'UNAUTHENTICATED' };
    }
    if (new Date(stored.expires_at).getTime() <= Date.now()) {
      return { ok: false, reason: 'UNAUTHENTICATED' };
    }

    const user = await findUserById(conn, stored.user_id);
    if (!user) return { ok: false, reason: 'UNAUTHENTICATED' };
    if (user.status === 'DISABLED') return { ok: false, reason: 'ACCOUNT_DISABLED' };
    // Phiên quản trị: nhân viên bị gỡ quyền thì không gia hạn được nữa
    if (area === 'admin' && !(await isStaffUser(conn, user.id))) {
      await revokeRefreshToken(conn, stored.id, null);
      return { ok: false, reason: 'ADMIN_ACCOUNT_REQUIRED' };
    }

    return { ok: true, tokens: await issueTokens(conn, user, userAgent, stored.id) };
  });

  if (!outcome.ok) throw new AppError(outcome.reason);
  return outcome.tokens;
}

/** Đăng xuất: đưa access token vào blacklist + thu hồi refresh token. Không báo lỗi nếu token đã hỏng. */
export async function logout(accessToken, rawRefreshToken) {
  if (accessToken) {
    const claims = decodeAccessTokenIgnoringExpiry(accessToken);
    if (claims) await invalidateToken(pool, claims.jti, new Date(claims.exp * 1000));
  }

  if (rawRefreshToken) {
    const stored = await findRefreshTokenByHash(pool, hashToken(rawRefreshToken));
    if (stored) await revokeRefreshToken(pool, stored.id, null);
  }

  await purgeExpiredInvalidatedTokens(pool);
}

/** Kiểm tra 1 access token còn dùng được không (giống /auth/introspect của bản Java) */
export async function introspect(token) {
  try {
    const claims = verifyAccessToken(token);
    if (await isTokenInvalidated(pool, claims.jti)) return false;
    const user = await findUserByEmail(pool, claims.email);
    return Boolean(user && user.status !== 'DISABLED');
  } catch {
    return false;
  }
}
