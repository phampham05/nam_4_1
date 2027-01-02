import crypto from 'node:crypto';
import { env } from '../../config/env.js';

/**
 * Mã hóa khóa bí mật 2FA trước khi lưu DB (AES-256-GCM: vừa bảo mật vừa phát hiện dữ liệu bị sửa).
 * Lộ database cũng KHÔNG lấy được khóa để sinh mã 2FA nếu không có khóa mã hóa trong .env.
 * Khóa 256 bit = HKDF-SHA256(MFA_ENCRYPTION_KEY, hoặc JWT_SECRET nếu chưa đặt riêng).
 * Định dạng lưu: "v1.<iv>.<tag>.<bản mã>" (base64url).
 */
let cachedKey = null;
function key() {
  cachedKey ??= Buffer.from(crypto.hkdfSync('sha256', env.MFA_ENCRYPTION_KEY ?? env.JWT_SECRET, 'np-bookstore', 'mfa-secret-v1', 32));
  return cachedKey;
}

export function sealSecret(plain) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const data = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final()]);
  return ['v1', iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), data.toString('base64url')].join('.');
}

export function openSecret(sealed) {
  const [version, iv, tag, data] = String(sealed).split('.');
  if (version !== 'v1' || !iv || !tag || !data) throw new Error('Invalid sealed secret');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key(), Buffer.from(iv, 'base64url'));
  decipher.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([decipher.update(Buffer.from(data, 'base64url')), decipher.final()]).toString('utf8');
}
