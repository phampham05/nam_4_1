import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { AppError } from '../../common/errors/app-error.js';
import { env } from '../../config/env.js';

/**
 * "Vé" tạm thời giữa 2 bước đăng nhập: đã đúng mật khẩu, còn chờ mã 2FA.
 * - Sống 5 phút, chỉ dùng cho /auth/2fa/* ; KHÔNG phải access token.
 * - Ký bằng khóa RIÊNG (HKDF từ JWT_SECRET, nhãn khác) + audience riêng
 *   -> đem vé này gọi API khác sẽ bị từ chối vì sai chữ ký.
 * purpose: 'login' (đã bật 2FA, chờ mã) | 'setup' (ADMIN chưa cài 2FA, phải cài xong mới vào được)
 */
export const CHALLENGE_TTL_SECONDS = 5 * 60;
const AUDIENCE = 'np-mfa-challenge';

let key = null;
const signingKey = () => (key ??= Buffer.from(crypto.hkdfSync('sha256', env.JWT_SECRET, 'np-bookstore', 'mfa-challenge-v1', 64)));

export function signChallenge({ userId, area, purpose }) {
  return jwt.sign({ purpose, area: area ?? null }, signingKey(), {
    algorithm: 'HS512',
    expiresIn: CHALLENGE_TTL_SECONDS,
    issuer: env.JWT_ISSUER,
    audience: AUDIENCE,
    subject: userId,
    jwtid: crypto.randomUUID(),
  });
}

/** Trả { userId, area, purpose } hoặc ném MFA_CHALLENGE_INVALID */
export function verifyChallenge(token, expectedPurpose) {
  let payload;
  try {
    payload = jwt.verify(String(token ?? ''), signingKey(), { algorithms: ['HS512'], issuer: env.JWT_ISSUER, audience: AUDIENCE });
  } catch {
    throw new AppError('MFA_CHALLENGE_INVALID');
  }
  if (typeof payload !== 'object' || !payload.sub || payload.purpose !== expectedPurpose) throw new AppError('MFA_CHALLENGE_INVALID');
  return { userId: payload.sub, area: payload.area ?? undefined, purpose: payload.purpose };
}
