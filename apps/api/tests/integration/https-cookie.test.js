import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { closeDatabase } from '../../src/config/database.js';
import { cleanupTestUsers, uniqueEmail } from '../helpers/test-utils.js';

/**
 * Giai đoạn 6D - HTTPS cục bộ: trình duyệt -> https://localhost:5173 (Vite) -> proxy -> API http://127.0.0.1:8080.
 * Proxy gửi X-Forwarded-Proto: https; API (trust proxy = loopback) hiểu là kết nối HTTPS và đặt cookie Secure.
 */
describe('Cookie Secure sau proxy HTTPS (integration)', () => {
  const app = createApp();
  const password = 'Secret123';
  const email = uniqueEmail('https_cookie');

  afterAll(async () => {
    await cleanupTestUsers();
    await closeDatabase();
  });

  const refreshCookie = (res) => [res.headers['set-cookie'] ?? []].flat().find((c) => c.startsWith('np_refresh='));

  it('Đăng nhập qua proxy HTTPS -> cookie refresh có Secure, HttpOnly, SameSite=Strict', async () => {
    await request(app).post('/auth/register').send({ email, password }).expect(200);
    const res = await request(app)
      .post('/auth/token')
      .set('X-Forwarded-Proto', 'https')
      .send({ email, password, area: 'shop' })
      .expect(200);
    const cookie = refreshCookie(res);
    expect(cookie).toMatch(/;\s*Secure/i);
    expect(cookie).toMatch(/;\s*HttpOnly/i);
    expect(cookie).toMatch(/;\s*SameSite=Strict/i);
  });

  it('Đăng xuất qua proxy HTTPS -> cookie xóa cũng có Secure (trình duyệt mới chịu xóa)', async () => {
    const login = await request(app).post('/auth/token').set('X-Forwarded-Proto', 'https').send({ email, password, area: 'shop' });
    const cookie = refreshCookie(login).split(';')[0];
    const res = await request(app).post('/auth/logout').set('X-Forwarded-Proto', 'https').set('Cookie', cookie);
    expect(refreshCookie(res)).toMatch(/;\s*Secure/i);
  });

  it('Gọi thẳng HTTP (test / Swagger) -> không gắn Secure, vẫn đăng nhập được như trước', async () => {
    const res = await request(app).post('/auth/token').send({ email, password, area: 'shop' }).expect(200);
    expect(refreshCookie(res)).not.toMatch(/;\s*Secure/i);
  });
});
