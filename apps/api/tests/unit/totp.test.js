import { describe, expect, it } from 'vitest';
import { base32Decode, base32Encode, generateSecret, hotp, otpauthUrl, totp, verifyTotp } from '../../src/modules/mfa/totp.js';

// Khóa mẫu trong phụ lục RFC 4226 / RFC 6238: "12345678901234567890" (ASCII)
const RFC_KEY = Buffer.from('12345678901234567890');
const RFC_KEY_B32 = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';

describe('TOTP - RFC 6238 (unit)', () => {
  it('HOTP khớp bộ giá trị kiểm thử của RFC 4226 (phụ lục D)', () => {
    const expected = ['755224', '287082', '359152', '969429', '338314', '254676', '287922', '162583', '399871', '520489'];
    expect(expected.map((_, counter) => hotp(RFC_KEY, counter))).toEqual(expected);
  });

  it('TOTP 8 chữ số khớp RFC 6238 (phụ lục B, SHA-1)', () => {
    // T = 59s -> bước 1; T = 1111111109s -> bước 37037036; T = 20000000000s -> bước 666666666
    expect(hotp(RFC_KEY, 1, 8)).toBe('94287082');
    expect(hotp(RFC_KEY, 37037036, 8)).toBe('07081804');
    expect(hotp(RFC_KEY, 666666666, 8)).toBe('65353130');
  });

  it('Base32 mã hóa / giải mã 2 chiều, đúng định dạng của Google Authenticator', () => {
    expect(base32Encode(RFC_KEY)).toBe(RFC_KEY_B32);
    expect(base32Decode(RFC_KEY_B32).equals(RFC_KEY)).toBe(true);
    expect(base32Decode('gezd gnbv-gy3tqojq gezdgnbvgy3tqojq').equals(RFC_KEY)).toBe(true);
  });

  it('Khóa bí mật mới: 160 bit (32 ký tự Base32), mỗi lần 1 khóa khác', () => {
    const a = generateSecret();
    expect(a).toHaveLength(32);
    expect(base32Decode(a).length).toBe(20);
    expect(a === generateSecret()).toBe(false);
  });

  it('verifyTotp chấp nhận mã hiện tại và lệch ±1 bước (30 giây), từ chối lệch 2 bước', () => {
    const now = 59_000; // bước 1
    expect(verifyTotp(RFC_KEY_B32, hotp(RFC_KEY, 1), { nowMs: now })).toBe(1);
    expect(verifyTotp(RFC_KEY_B32, hotp(RFC_KEY, 0), { nowMs: now })).toBe(0);
    expect(verifyTotp(RFC_KEY_B32, hotp(RFC_KEY, 2), { nowMs: now })).toBe(2);
    expect(verifyTotp(RFC_KEY_B32, hotp(RFC_KEY, 3), { nowMs: now })).toBeNull();
  });

  it('Chống dùng lại: mã của bước đã dùng (lastStep) hoặc cũ hơn bị từ chối', () => {
    const now = 59_000;
    expect(verifyTotp(RFC_KEY_B32, hotp(RFC_KEY, 1), { nowMs: now, lastStep: 1 })).toBeNull();
    expect(verifyTotp(RFC_KEY_B32, hotp(RFC_KEY, 0), { nowMs: now, lastStep: 1 })).toBeNull();
    expect(verifyTotp(RFC_KEY_B32, hotp(RFC_KEY, 2), { nowMs: now, lastStep: 1 })).toBe(2);
  });

  it('Mã sai định dạng (không đủ 6 số, có chữ) bị từ chối ngay', () => {
    expect(verifyTotp(RFC_KEY_B32, '12345')).toBeNull();
    expect(verifyTotp(RFC_KEY_B32, '12345a')).toBeNull();
    expect(verifyTotp(RFC_KEY_B32, 123456)).toBeNull();
  });

  it('totp() của thời điểm hiện tại được verifyTotp chấp nhận', () => {
    const secret = generateSecret();
    expect(verifyTotp(secret, totp(secret)) === null).toBe(false);
  });

  it('otpauth:// có đủ secret, issuer, thuật toán để quét QR', () => {
    const url = otpauthUrl({ issuer: 'PP Bookstore', account: 'admin@admin.com', secret: RFC_KEY_B32 });
    expect(url.startsWith('otpauth://totp/PP%20Bookstore%3Aadmin%40admin.com?')).toBe(true);
    const params = new URL(url).searchParams;
    expect(params.get('secret')).toBe(RFC_KEY_B32);
    expect(params.get('issuer')).toBe('PP Bookstore');
    expect(params.get('digits')).toBe('6');
    expect(params.get('period')).toBe('30');
  });
});
