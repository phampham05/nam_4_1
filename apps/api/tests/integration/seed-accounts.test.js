import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { closeDatabase, pool } from '../../src/config/database.js';

/**
 * Kiểm tra tài khoản CÓ SẴN trong database/bookstore.sql vẫn đăng nhập được
 * -> chứng minh mật khẩu BCrypt do bản Java tạo tương thích với bản Node.js.
 */
describe('Tài khoản có sẵn từ bản Java (integration)', () => {
  const app = createApp();
  const seedEmails = ['a@gmail.com', 'admin@admin.com'];

  afterAll(async () => {
    // Dọn refresh token mà test vừa tạo cho 2 tài khoản này
    await pool.query(
      'DELETE rt FROM refresh_token rt JOIN `user` u ON u.id = rt.user_id WHERE u.email IN (?)',
      [seedEmails],
    );
    await closeDatabase();
  });

  it('a@gmail.com / 123456 đăng nhập được', async () => {
    const res = await request(app).post('/auth/token').send({ email: 'a@gmail.com', password: '123456' });
    expect(res.status).toBe(200);
    expect(res.body.result.authenticated).toBe(true);
  });

  it('admin@admin.com / 12345678 đúng mật khẩu -> chuyển sang bước 2FA bắt buộc của ADMIN (Giai đoạn 6B)', async () => {
    const login = await request(app).post('/auth/admin/token').send({ email: 'admin@admin.com', password: '12345678' });
    expect(login.status).toBe(200);
    // Chưa cài 2FA -> mfaSetupRequired; đã cài bằng Google Authenticator -> mfaRequired. Cả 2 đều chưa cấp token.
    expect(login.body.result.authenticated).toBe(false);
    expect(login.body.result.mfaRequired || login.body.result.mfaSetupRequired).toBe(true);
    expect(login.body.result.token).toBeUndefined();
    expect(login.headers['set-cookie']).toBeUndefined();
  });
});
