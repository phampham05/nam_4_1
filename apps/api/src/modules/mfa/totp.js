import crypto from 'node:crypto';

/**
 * TOTP - mật khẩu dùng một lần theo thời gian (RFC 6238, dựa trên HOTP RFC 4226).
 * Tương thích Google Authenticator / Microsoft Authenticator: HMAC-SHA1, 6 chữ số, chu kỳ 30 giây.
 * Tự viết bằng node:crypto, không cần thư viện ngoài.
 */

export const TOTP_PERIOD = 30;
export const TOTP_DIGITS = 6;
const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/** Mã hóa Base32 (RFC 4648, không có dấu "=") - định dạng khóa bí mật của ứng dụng xác thực */
export function base32Encode(buf) {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += BASE32[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(text) {
  const clean = String(text).toUpperCase().replace(/[\s=-]/g, '');
  let bits = 0;
  let value = 0;
  const out = [];
  for (const ch of clean) {
    const idx = BASE32.indexOf(ch);
    if (idx < 0) throw new Error('Invalid base32 character');
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/** Khóa bí mật mới: 20 byte ngẫu nhiên (160 bit, đúng khuyến nghị của RFC 4226 cho HMAC-SHA1) */
export function generateSecret() {
  return base32Encode(crypto.randomBytes(20));
}

/** HOTP(K, C) = Truncate(HMAC-SHA1(K, C)) mod 10^digits */
export function hotp(secret, counter, digits = TOTP_DIGITS) {
  const key = Buffer.isBuffer(secret) ? secret : base32Decode(secret);
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const mac = crypto.createHmac('sha1', key).update(msg).digest();
  const offset = mac[mac.length - 1] & 0x0f;
  const binary = ((mac[offset] & 0x7f) << 24) | (mac[offset + 1] << 16) | (mac[offset + 2] << 8) | mac[offset + 3];
  return String(binary % 10 ** digits).padStart(digits, '0');
}

/** Bước thời gian hiện tại: T = floor(unix giây / 30) */
export const currentStep = (nowMs = Date.now()) => Math.floor(nowMs / 1000 / TOTP_PERIOD);

export const totp = (secret, nowMs = Date.now()) => hotp(secret, currentStep(nowMs));

/**
 * Kiểm tra mã người dùng nhập. Chấp nhận lệch ±window bước (đồng hồ điện thoại lệch ~30 giây).
 * Chống dùng lại (replay): bước đã dùng lần trước (lastStep) và các bước cũ hơn bị từ chối.
 * -> trả về bước khớp (để lưu lại làm lastStep) hoặc null.
 */
export function verifyTotp(secret, code, { nowMs = Date.now(), window = 1, lastStep = null } = {}) {
  if (typeof code !== 'string' || !/^\d{6}$/.test(code)) return null;
  const key = base32Decode(secret);
  const now = currentStep(nowMs);
  for (let step = now - window; step <= now + window; step += 1) {
    if (lastStep !== null && step <= lastStep) continue;
    const expected = hotp(key, step);
    if (crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(code))) return step;
  }
  return null;
}

/** Liên kết otpauth:// để ứng dụng xác thực quét mã QR (định dạng Key Uri của Google Authenticator) */
export function otpauthUrl({ issuer, account, secret }) {
  const label = encodeURIComponent(`${issuer}:${account}`);
  const params = new URLSearchParams({ secret, issuer, algorithm: 'SHA1', digits: String(TOTP_DIGITS), period: String(TOTP_PERIOD) });
  return `otpauth://totp/${label}?${params.toString()}`;
}
