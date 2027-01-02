import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { closeDatabase } from '../../src/config/database.js';
import { env } from '../../src/config/env.js';
import { cleanupTestUsers, uniqueEmail } from '../helpers/test-utils.js';
import { PASSWORD, refreshCookieOf } from './helpers.js';

/**
 * Tấn công CSRF và đọc dữ liệu chéo trang (Cross-Site Request Forgery / CORS).
 * Kịch bản: nạn nhân đang đăng nhập, mở trang evil.com; trang đó tự gửi request tới API.
 * Phòng thủ:
 * - API thao tác dữ liệu chỉ nhận access token ở header Authorization (trình duyệt KHÔNG tự gắn như cookie)
 * - Cookie refresh: HttpOnly + SameSite=Strict + path /auth -> không đi kèm request từ trang khác
 * - CORS chỉ cho origin trong CORS_ORIGINS -> evil.com không đọc được phản hồi
 */
describe('Bảo mật: CSRF / CORS', () => {
  const app = createApp();
  const email = uniqueEmail('sec_csrf');
  const EVIL = 'https://evil.example.com';
  const GOOD = env.CORS_ORIGINS.split(',')[0].trim();
  let cookie;

  beforeAll(async () => {
    await request(app).post('/auth/register').send({ email, password: PASSWORD }).expect(200);
    const login = await request(app).post('/auth/token').send({ email, password: PASSWORD, area: 'shop' }).expect(200);
    cookie = refreshCookieOf(login);
  });

  afterAll(async () => {
    await cleanupTestUsers();
    await closeDatabase();
  });

  it('Cookie refresh: HttpOnly (JS không đọc được), SameSite=Strict, chỉ gửi tới /auth', () => {
    expect(cookie).toMatch(/;\s*HttpOnly/i);
    expect(cookie).toMatch(/;\s*SameSite=Strict/i);
    expect(cookie).toMatch(/;\s*Path=\/auth(;|$)/i);
  });

  it('Trang giả gửi request thay đổi dữ liệu chỉ kèm cookie (không có Authorization) -> 401', async () => {
    const raw = cookie.split(';')[0];
    for (const [method, url, body] of [
      ['post', '/orders', { phone: '0912345678', address: 'Địa chỉ kẻ gian' }],
      ['post', '/cart', { bookId: 'x', quantity: 1 }],
      ['put', '/users/me', { fullName: 'Bị đổi tên' }],
      ['post', '/auth/change-password', { oldPassword: PASSWORD, newPassword: 'Hacked123' }],
    ]) {
      const res = await request(app)[method](url).set('Cookie', raw).set('Origin', EVIL).send(body);
      expect(res.status).toBe(401);
    }
  });

  it('Preflight CORS từ evil.com -> không có Access-Control-Allow-Origin (trình duyệt chặn)', async () => {
    const res = await request(app)
      .options('/users/my-info')
      .set('Origin', EVIL)
      .set('Access-Control-Request-Method', 'GET')
      .set('Access-Control-Request-Headers', 'authorization');
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('evil.com gọi /auth/refresh: dù có cookie, phản hồi không có Access-Control-Allow-Origin -> không đọc được token', async () => {
    const res = await request(app).post('/auth/refresh').set('Origin', EVIL);
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
    // Thư viện cors luôn gửi Allow-Credentials: true; thiếu Allow-Origin khớp thì trình duyệt vẫn chặn đọc phản hồi
  });

  it('Origin hợp lệ (web của dự án) -> được phép, kèm credentials', async () => {
    const res = await request(app)
      .options('/users/my-info')
      .set('Origin', GOOD)
      .set('Access-Control-Request-Method', 'GET')
      .set('Access-Control-Request-Headers', 'authorization');
    expect(res.headers['access-control-allow-origin']).toBe(GOOD);
    expect(res.headers['access-control-allow-credentials']).toBe('true');
  });
});
