import jwt from 'jsonwebtoken';
import { describe, expect, it } from 'vitest';
import { env } from '../../src/config/env.js';
import { verifyAccessToken } from '../../src/modules/auth/token.service.js';
import { signChallenge, verifyChallenge } from '../../src/modules/mfa/challenge-token.js';
import { generateRecoveryCodes, hashRecoveryCode, normalizeRecoveryCode } from '../../src/modules/mfa/recovery-codes.js';
import { openSecret, sealSecret } from '../../src/modules/mfa/secret-box.js';

describe('2FA - lưu trữ an toàn (unit)', () => {
  it('Khóa TOTP được mã hóa AES-256-GCM: bản mã khác nhau mỗi lần, giải mã ra đúng bản gốc', () => {
    const a = sealSecret('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
    const b = sealSecret('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
    expect(a.startsWith('v1.')).toBe(true);
    expect(a.includes('GEZDGNBV')).toBe(false);
    expect(a === b).toBe(false); // IV ngẫu nhiên
    expect(openSecret(a)).toBe('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
  });

  it('Bản mã bị sửa 1 ký tự -> GCM phát hiện, không giải mã được', () => {
    const parts = sealSecret('SECRET').split('.');
    const data = parts[3];
    parts[3] = (data[0] === 'A' ? 'B' : 'A') + data.slice(1);
    expect(() => openSecret(parts.join('.'))).toThrow();
  });

  it('10 mã dự phòng dạng XXXXX-XXXXX, không trùng, không có ký tự dễ nhầm (0, O, 1, I, L)', () => {
    const codes = generateRecoveryCodes();
    expect(codes).toHaveLength(10);
    expect(new Set(codes).size).toBe(10);
    codes.forEach((c) => expect(c).toMatch(/^[A-HJKMNP-Z2-9]{5}-[A-HJKMNP-Z2-9]{5}$/));
  });

  it('Mã dự phòng chỉ lưu HMAC; nhập thường/hoa, có dấu cách vẫn khớp', () => {
    const hash = hashRecoveryCode('ABCDE-FGH23');
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hashRecoveryCode(' abcde fgh23 ')).toBe(hash);
    expect(normalizeRecoveryCode('ab-cd e')).toBe('ABCDE');
    expect(hashRecoveryCode('ABCDE-FGH24') === hash).toBe(false);
  });

  it('Vé 2FA: đúng mục đích mới dùng được; KHÔNG dùng được như access token', () => {
    const ticket = signChallenge({ userId: 'u-1', area: 'admin', purpose: 'login' });
    expect(verifyChallenge(ticket, 'login')).toEqual({ userId: 'u-1', area: 'admin', purpose: 'login' });
    expect(() => verifyChallenge(ticket, 'setup')).toThrow();
    expect(() => verifyAccessToken(ticket)).toThrow(); // khóa ký khác -> sai chữ ký
  });

  it('Vé ký bằng JWT_SECRET gốc (kẻ tấn công tự tạo) bị từ chối', () => {
    const forged = jwt.sign({ purpose: 'login', area: null }, env.JWT_SECRET, {
      algorithm: 'HS512',
      issuer: env.JWT_ISSUER,
      audience: 'np-mfa-challenge',
      subject: 'u-1',
      expiresIn: 60,
    });
    expect(() => verifyChallenge(forged, 'login')).toThrow();
  });
});
