import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { AppError } from '../../common/errors/app-error.js';
import { env } from '../../config/env.js';

/** Tạo claim "scope" giống bản Java: "ROLE_ADMIN BOOK_MANAGE ..." */
export function buildScope(roles) {
  const parts = new Set();
  for (const role of roles) {
    parts.add(`ROLE_${role.name}`);
    role.permissions.forEach((p) => parts.add(p.name));
  }
  return [...parts].join(' ');
}

/** Access token: JWT ký HS512, sống ngắn (mặc định 15 phút) */
export function signAccessToken(email, scope) {
  const jti = crypto.randomUUID();
  const token = jwt.sign({ scope }, env.JWT_SECRET, {
    algorithm: 'HS512',
    expiresIn: env.ACCESS_TOKEN_TTL_SECONDS,
    issuer: env.JWT_ISSUER,
    subject: email,
    jwtid: jti,
  });
  return { token, jti };
}

/**
 * Kiểm tra chữ ký + hạn dùng + issuer. Chỉ chấp nhận HS512
 * (chặn tấn công đổi thuật toán, vd: "alg": "none").
 * Trả về { email, jti, exp, roles, permissions }
 */
export function verifyAccessToken(token) {
  let payload;
  try {
    payload = jwt.verify(token, env.JWT_SECRET, {
      algorithms: ['HS512'],
      issuer: env.JWT_ISSUER,
    });
  } catch {
    throw new AppError('UNAUTHENTICATED');
  }

  if (typeof payload === 'string' || !payload.sub || !payload.jti || !payload.exp) {
    throw new AppError('UNAUTHENTICATED');
  }

  const scope = typeof payload.scope === 'string' ? payload.scope : '';
  const parts = scope.split(' ').filter(Boolean);

  return {
    email: payload.sub,
    jti: payload.jti,
    exp: payload.exp,
    roles: parts.filter((p) => p.startsWith('ROLE_')).map((p) => p.slice('ROLE_'.length)),
    permissions: parts.filter((p) => !p.startsWith('ROLE_')),
  };
}

/** Đọc claim mà KHÔNG kiểm tra hạn dùng (chỉ dùng khi đăng xuất token đã/sắp hết hạn) */
export function decodeAccessTokenIgnoringExpiry(token) {
  try {
    const payload = jwt.verify(token, env.JWT_SECRET, {
      algorithms: ['HS512'],
      issuer: env.JWT_ISSUER,
      ignoreExpiration: true,
    });
    if (typeof payload === 'string' || !payload.jti || !payload.exp) return null;
    return { jti: payload.jti, exp: payload.exp };
  } catch {
    return null;
  }
}

/**
 * Refresh token: chuỗi ngẫu nhiên 48 byte (không phải JWT).
 * DB chỉ lưu bản băm SHA-256 -> lộ database cũng không dùng được token.
 */
export function generateRefreshToken() {
  const raw = crypto.randomBytes(48).toString('base64url');
  return { raw, hash: hashToken(raw) };
}

export function hashToken(raw) {
  return crypto.createHash('sha256').update(raw).digest('hex');
}
