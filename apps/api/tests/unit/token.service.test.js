import jwt from 'jsonwebtoken';
import { describe, expect, it } from 'vitest';
import { env } from '../../src/config/env.js';
import {
  buildScope,
  generateRefreshToken,
  hashToken,
  signAccessToken,
  verifyAccessToken,
} from '../../src/modules/auth/token.service.js';

describe('token.service (unit)', () => {
  it('buildScope tạo chuỗi giống bản Java: "ROLE_X PERM_A ..."', () => {
    const scope = buildScope([
      { name: 'STAFF', description: null, permissions: [{ name: 'BOOK_MANAGE', description: null }] },
      { name: 'USER', description: null, permissions: [] },
    ]);
    expect(scope).toBe('ROLE_STAFF BOOK_MANAGE ROLE_USER');
  });

  it('Ký rồi xác minh access token -> đọc đúng email, role, permission', () => {
    const { token, jti } = signAccessToken('a@test.local', 'ROLE_ADMIN USER_MANAGE');
    const claims = verifyAccessToken(token);
    expect(claims.email).toBe('a@test.local');
    expect(claims.jti).toBe(jti);
    expect(claims.roles).toEqual(['ADMIN']);
    expect(claims.permissions).toEqual(['USER_MANAGE']);
  });

  it('Token ký bằng khóa khác -> bị từ chối', () => {
    const fake = jwt.sign({ scope: 'ROLE_ADMIN' }, 'x'.repeat(64), {
      algorithm: 'HS512',
      issuer: env.JWT_ISSUER,
      subject: 'hacker@test.local',
      jwtid: 'fake',
      expiresIn: 60,
    });
    expect(() => verifyAccessToken(fake)).toThrowError(/Unauthenticated/);
  });

  it('Token "alg: none" (không có chữ ký) -> bị từ chối', () => {
    const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
    const payload = Buffer.from(
      JSON.stringify({ sub: 'hacker@test.local', scope: 'ROLE_ADMIN', jti: 'x', iss: env.JWT_ISSUER, exp: 9999999999 }),
    ).toString('base64url');
    expect(() => verifyAccessToken(`${header}.${payload}.`)).toThrowError(/Unauthenticated/);
  });

  it('Token hết hạn -> bị từ chối', () => {
    const expired = jwt.sign({ scope: '' }, env.JWT_SECRET, {
      algorithm: 'HS512',
      issuer: env.JWT_ISSUER,
      subject: 'a@test.local',
      jwtid: 'old',
      expiresIn: -10,
    });
    expect(() => verifyAccessToken(expired)).toThrowError(/Unauthenticated/);
  });

  it('Refresh token ngẫu nhiên, chỉ lưu bản băm SHA-256 (64 ký tự hex)', () => {
    const a = generateRefreshToken();
    const b = generateRefreshToken();
    expect(a.raw).not.toBe(b.raw);
    expect(a.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(a.hash).toBe(hashToken(a.raw));
    expect(a.hash).not.toContain(a.raw);
  });
});
