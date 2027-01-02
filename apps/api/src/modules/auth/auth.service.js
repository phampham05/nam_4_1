import crypto from 'node:crypto';
import { AppError } from '../../common/errors/app-error.js';
import { DUMMY_PASSWORD_HASH, verifyPassword } from '../../common/password.js';
import { pool, withTransaction } from '../../config/database.js';
import { env } from '../../config/env.js';
import { signChallenge, verifyChallenge } from '../mfa/challenge-token.js';
import * as mfaService from '../mfa/mfa.service.js';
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

  // Giai đoạn 6B: đúng mật khẩu mới chỉ là bước 1.
  // - Đã bật 2FA -> chưa cấp token, trả "vé" mfaToken để nhập mã 6 số ở bước 2
  // - ADMIN chưa cài 2FA -> bắt buộc cài ngay (vé purpose 'setup'), cài xong mới cấp token
  if (await mfaService.isMfaEnabled(pool, user.id)) {
    return { mfaRequired: true, mfaToken: signChallenge({ userId: user.id, area, purpose: 'login' }) };
  }
  if (await mfaService.isMfaRequired(pool, user.id)) {
    return { mfaSetupRequired: true, mfaToken: signChallenge({ userId: user.id, area, purpose: 'setup' }) };
  }
  return issueTokens(pool, user, userAgent);
}

/**
 * Vé 2FA chỉ dùng được ở đúng khu đã cấp: vé của /auth/admin/token chỉ dùng ở /auth/admin/2fa/*,
 * vé của /auth/token chỉ dùng ở /auth/2fa/* (mỗi khu đặt cookie refresh riêng).
 */
async function loadChallengeUser(mfaToken, purpose, routeArea) {
  const challenge = verifyChallenge(mfaToken, purpose);
  const isAdminRoute = routeArea === 'admin';
  if ((challenge.area === 'admin') !== isAdminRoute) throw new AppError('MFA_CHALLENGE_INVALID');

  const user = await findUserById(pool, challenge.userId);
  if (!user) throw new AppError('MFA_CHALLENGE_INVALID');
  assertActive(user);
  await assertArea(pool, user, challenge.area); // quyền có thể đã bị gỡ trong 5 phút chờ nhập mã
  return user;
}

/** Bước 2 đăng nhập: mã 6 số hoặc mã dự phòng đúng -> cấp token như đăng nhập thường */
export async function completeMfaLogin(mfaToken, { code, recoveryCode }, userAgent, routeArea) {
  const user = await loadChallengeUser(mfaToken, 'login', routeArea);
  const { method } = await mfaService.verifySecondFactor(user.id, { code, recoveryCode });
  const tokens = await issueTokens(pool, user, userAgent);
  const recoveryCodesLeft = method === 'recovery' ? (await mfaService.getStatus(user.id)).recoveryCodesLeft : undefined;
  return { ...tokens, recoveryCodesLeft };
}

/** ADMIN đăng nhập lần đầu: tạo mã QR để cài Google Authenticator */
export async function startRequiredSetup(mfaToken, routeArea) {
  const user = await loadChallengeUser(mfaToken, 'setup', routeArea);
  return mfaService.startSetup(user.id);
}

/** ADMIN nhập đúng mã lần đầu -> bật 2FA + cấp token + 10 mã dự phòng */
export async function completeRequiredSetup(mfaToken, code, userAgent, routeArea) {
  const user = await loadChallengeUser(mfaToken, 'setup', routeArea);
  const { recoveryCodes } = await mfaService.confirmSetup(user.id, code);
  return { ...(await issueTokens(pool, user, userAgent)), recoveryCodes };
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
    // ADMIN chưa cài 2FA (vd: phiên cũ từ trước Giai đoạn 6B) -> không gia hạn, phải đăng nhập lại và cài 2FA
    if ((await mfaService.isMfaRequired(conn, user.id)) && !(await mfaService.isMfaEnabled(conn, user.id))) {
      await revokeRefreshToken(conn, stored.id, null);
      return { ok: false, reason: 'MFA_SETUP_REQUIRED' };
    }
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
