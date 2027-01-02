import express from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { closeDatabase, pool } from '../../src/config/database.js';
import { env } from '../../src/config/env.js';
import { errorHandler } from '../../src/middlewares/error-handler.js';
import { createRateLimiter } from '../../src/middlewares/rate-limit.js';
import { cleanupTestUsers, uniqueEmail } from '../helpers/test-utils.js';
import { PASSWORD } from './helpers.js';

/**
 * Tấn công dò mật khẩu (brute force / credential stuffing) và lưu mật khẩu.
 * Phòng thủ: giới hạn số lần thử theo IP, thông báo lỗi giống nhau (không dò được email nào tồn tại),
 * mật khẩu băm bcrypt, chính sách mật khẩu mạnh, 2FA khóa 15 phút sau 5 lần sai (đã test ở mfa.test.js).
 */
describe('Bảo mật: Dò mật khẩu và lưu mật khẩu', () => {
  const app = createApp();
  const email = uniqueEmail('sec_brute');

  beforeAll(async () => {
    await request(app).post('/auth/register').send({ email, password: PASSWORD }).expect(200);
  });

  afterAll(async () => {
    await cleanupTestUsers();
    await closeDatabase();
  });

  it('Giới hạn tần suất: vượt ngưỡng -> 429 (1429), có header RateLimit cho client biết', async () => {
    // Bộ giới hạn giống authRateLimiter, ngưỡng nhỏ để test nhanh (môi trường test tắt giới hạn thật)
    const mini = express();
    mini.post('/login', createRateLimiter({ windowMs: 60_000, limit: 3 }), (req, res) => res.status(401).json({ code: 1006 }));
    mini.use(errorHandler);

    for (let i = 0; i < 3; i += 1) await request(mini).post('/login').expect(401);
    const blocked = await request(mini).post('/login').expect(429);
    expect(blocked.body.code).toBe(1429);
    expect(blocked.headers.ratelimit ?? blocked.headers['ratelimit-policy']).toBeDefined();
  });

  it('Ngưỡng thật cho đăng nhập/đăng ký (AUTH_RATE_LIMIT_MAX) đủ chặt: ≤ 50 lần / 15 phút / IP', () => {
    expect(env.AUTH_RATE_LIMIT_MAX).toBeGreaterThan(0);
    expect(env.AUTH_RATE_LIMIT_MAX).toBeLessThanOrEqual(50);
  });

  it('Sai mật khẩu và email không tồn tại trả CÙNG mã lỗi -> không dò được email nào đã đăng ký', async () => {
    const wrongPassword = await request(app).post('/auth/token').send({ email, password: 'SaiMatKhau1' }).expect(401);
    const noUser = await request(app).post('/auth/token').send({ email: `khong_ton_tai_${Date.now()}@it-test.local`, password: 'SaiMatKhau1' }).expect(401);
    expect(noUser.body).toEqual(wrongPassword.body);
  });

  it('Mật khẩu lưu dạng băm bcrypt (có salt), không lưu bản rõ; 2 người cùng mật khẩu -> 2 hash khác nhau', async () => {
    const other = uniqueEmail('sec_brute_2');
    await request(app).post('/auth/register').send({ email: other, password: PASSWORD }).expect(200);
    const [rows] = await pool.query('SELECT email, password FROM `user` WHERE email IN (?, ?)', [email, other]);
    expect(rows).toHaveLength(2);
    rows.forEach((r) => {
      expect(r.password).toMatch(/^\$2[aby]\$\d{2}\$/);
      expect(r.password).not.toContain(PASSWORD);
      expect(Number(r.password.split('$')[2])).toBeGreaterThanOrEqual(10); // cost ≥ 10
    });
    expect(rows[0].password).not.toBe(rows[1].password);
  });

  it.each(['12345678', 'abcdefgh', 'Ab1'])('Mật khẩu yếu "%s" bị từ chối khi đăng ký', async (weak) => {
    const res = await request(app).post('/auth/register').send({ email: uniqueEmail('sec_weak'), password: weak });
    expect(res.status).toBe(400);
  });

  it('Thông tin tài khoản trả về không bao giờ chứa hash mật khẩu', async () => {
    const token = (await request(app).post('/auth/token').send({ email, password: PASSWORD, area: 'shop' }).expect(200)).body.result.token;
    const me = await request(app).get('/users/my-info').set('Authorization', `Bearer ${token}`).expect(200);
    expect(me.body.result.password).toBeUndefined();
    expect(JSON.stringify(me.body)).not.toMatch(/\$2[aby]\$/);
  });
});
