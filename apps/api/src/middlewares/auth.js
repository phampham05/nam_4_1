import { AppError } from '../common/errors/app-error.js';
import { Role } from '../common/permissions.js';
import { pool } from '../config/database.js';
import { isTokenInvalidated } from '../modules/auth/invalidated-token.repository.js';
import { verifyAccessToken } from '../modules/auth/token.service.js';
import { findUserByEmail } from '../modules/users/user.repository.js';

/** Lấy access token từ header "Authorization: Bearer <token>" */
export function extractBearerToken(req) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) return undefined;
  const token = header.slice('Bearer '.length).trim();
  return token || undefined;
}

/**
 * AUTHENTICATION: bắt buộc có access token hợp lệ.
 * Kiểm tra: chữ ký + hạn dùng + chưa bị đăng xuất + tài khoản còn hoạt động.
 * Thành công -> gắn req.auth = { userId, email, jti, exp, roles, permissions }
 */
export async function authenticate(req, res, next) {
  const token = extractBearerToken(req);
  if (!token) throw new AppError('UNAUTHENTICATED');

  const claims = verifyAccessToken(token);
  if (await isTokenInvalidated(pool, claims.jti)) throw new AppError('UNAUTHENTICATED');

  const user = await findUserByEmail(pool, claims.email);
  if (!user) throw new AppError('UNAUTHENTICATED');
  if (user.status === 'DISABLED') throw new AppError('ACCOUNT_DISABLED');

  req.auth = {
    userId: user.id,
    email: user.email,
    jti: claims.jti,
    exp: claims.exp,
    roles: claims.roles,
    permissions: claims.permissions,
  };
  next();
}

/**
 * AUTHORIZATION (RBAC): cho phép nếu người dùng có ÍT NHẤT 1 quyền trong danh sách.
 * ADMIN luôn được phép (quản trị viên cao nhất).
 * Ví dụ: router.get('/', authorize(Permission.USER_MANAGE), handler)
 */
export function authorize(...required) {
  return (req, res, next) => {
    const auth = req.auth;
    if (!auth) throw new AppError('UNAUTHENTICATED');

    const isAdmin = auth.roles.includes(Role.ADMIN);
    const allowed = required.some((permission) => auth.permissions.includes(permission));
    if (!isAdmin && !allowed) throw new AppError('UNAUTHORIZED');

    next();
  };
}

/**
 * Chỉ KHÁCH HÀNG được mua hàng (thêm giỏ, đặt đơn). Tài khoản nhân viên (ADMIN / STAFF) bị chặn
 * -> tách bạch vai trò, nhân viên không tự tạo đơn cho mình (Giai đoạn 7A).
 */
export function customerOnly(req, res, next) {
  const roles = req.auth?.roles ?? [];
  if (roles.includes(Role.ADMIN) || roles.includes(Role.STAFF)) throw new AppError('STAFF_CANNOT_PURCHASE');
  next();
}

/** Lấy req.auth trong route đã qua authenticate */
export function currentAuth(req) {
  if (!req.auth) throw new AppError('UNAUTHENTICATED');
  return req.auth;
}
