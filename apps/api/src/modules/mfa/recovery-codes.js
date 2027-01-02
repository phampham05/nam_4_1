import crypto from 'node:crypto';
import { env } from '../../config/env.js';

/**
 * Mã dự phòng 2FA: 10 mã, mỗi mã 10 ký tự dạng "ABCDE-FGH23" (~50 bit ngẫu nhiên), dùng 1 lần.
 * Bảng chữ cái bỏ các ký tự dễ nhầm (0/O, 1/I/L) để người dùng chép tay không sai.
 * DB chỉ lưu HMAC-SHA256(khóa bí mật của server, mã) -> lộ DB cũng không dò ngược được mã.
 */
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const RECOVERY_CODE_COUNT = 10;

export function generateRecoveryCodes(count = RECOVERY_CODE_COUNT) {
  return Array.from({ length: count }, () => {
    const chars = Array.from({ length: 10 }, () => ALPHABET[crypto.randomInt(ALPHABET.length)]).join('');
    return `${chars.slice(0, 5)}-${chars.slice(5)}`;
  });
}

/** Chuẩn hóa mã người dùng nhập: bỏ khoảng trắng / gạch nối, viết hoa */
export const normalizeRecoveryCode = (code) => String(code ?? '').toUpperCase().replace(/[\s-]/g, '');

let pepper = null;
export function hashRecoveryCode(code) {
  pepper ??= Buffer.from(crypto.hkdfSync('sha256', env.MFA_ENCRYPTION_KEY ?? env.JWT_SECRET, 'np-bookstore', 'mfa-recovery-v1', 32));
  return crypto.createHmac('sha256', pepper).update(normalizeRecoveryCode(code)).digest('hex');
}
