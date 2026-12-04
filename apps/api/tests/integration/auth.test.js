import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { closeDatabase } from '../../src/config/database.js';
import { cleanupTestUsers, getRefreshCookie, getSetCookieHeader, uniqueEmail } from '../helpers/test-utils.js';

/**
 * Integration test Giai đoạn 1B: Đăng ký / Đăng nhập / Refresh / Đăng xuất / Đổi mật khẩu.
 * Chạy trên MySQL thật. Tài khoản test có đuôi @it-test.local và được xóa sau khi chạy.
 */
describe('Auth (integration)', () => {
  const app = createApp();
  const email = uniqueEmail('auth');
  const password = 'Secret123';
  let accessToken = '';
  let refreshCookie = '';

  afterAll(async () => {
    await cleanupTestUsers();
    await closeDatabase();
  });

  it('Đăng ký thành công -> role USER, KHÔNG trả về mật khẩu', async () => {
    const res = await request(app)
      .post('/auth/register')
      .send({ email, password, fullName: 'Người Dùng Test' })
      .expect(200);

    expect(res.body.code).toBe(1000);
    expect(res.body.result.email).toBe(email);
    expect(res.body.result.status).toBe('ACTIVE');
    expect(res.body.result.roles.map((r) => r.name)).toEqual(['USER']);
    expect(JSON.stringify(res.body)).not.toContain('password');
  });

  it('Đăng ký trùng email -> 1002', async () => {
    const res = await request(app).post('/auth/register').send({ email, password }).expect(400);
    expect(res.body.code).toBe(1002);
  });

  it('Mass assignment: tự gửi roles=ADMIN, status=DISABLED khi đăng ký -> bị bỏ qua', async () => {
    const res = await request(app)
      .post('/auth/register')
      .send({ email: uniqueEmail('mass'), password, roles: ['ADMIN'], status: 'DISABLED', id: 'hack' })
      .expect(200);
    expect(res.body.result.roles.map((r) => r.name)).toEqual(['USER']);
    expect(res.body.result.status).toBe('ACTIVE');
    expect(res.body.result.id).not.toBe('hack');
  });

  it('Sai mật khẩu và email không tồn tại -> CÙNG lỗi 1006 (chống dò email)', async () => {
    const wrongPassword = await request(app).post('/auth/token').send({ email, password: 'sai-mat-khau' });
    const noSuchUser = await request(app)
      .post('/auth/token')
      .send({ email: uniqueEmail('khong-ton-tai'), password: 'sai-mat-khau' });

    expect(wrongPassword.status).toBe(401);
    expect(noSuchUser.status).toBe(401);
    expect(wrongPassword.body).toEqual(noSuchUser.body);
    expect(wrongPassword.body.code).toBe(1006);
  });

  it('SQL Injection ở ô email -> không đăng nhập được', async () => {
    const res = await request(app).post('/auth/token').send({ email: "' OR '1'='1' -- ", password: "' OR '1'='1" });
    expect(res.status).toBe(401);
    expect(res.body.code).toBe(1006);
  });

  it('Đăng nhập đúng -> trả token + cookie refresh HttpOnly, SameSite=Strict', async () => {
    const res = await request(app).post('/auth/token').send({ email, password }).expect(200);

    expect(res.body.result.authenticated).toBe(true);
    expect(typeof res.body.result.token).toBe('string');
    expect(res.body.result).not.toHaveProperty('refreshToken');

    const setCookie = getSetCookieHeader(res);
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('SameSite=Strict');
    expect(setCookie).toContain('Path=/auth');

    accessToken = res.body.result.token;
    refreshCookie = getRefreshCookie(res) ?? '';
    expect(refreshCookie).not.toBe('');
  });

  it('/users/my-info: không có token -> 1006; có token -> đúng thông tin', async () => {
    const noToken = await request(app).get('/users/my-info').expect(401);
    expect(noToken.body.code).toBe(1006);

    const res = await request(app).get('/users/my-info').set('Authorization', `Bearer ${accessToken}`).expect(200);
    expect(res.body.result.email).toBe(email);
  });

  it('Token bị sửa nội dung (giả mạo quyền ADMIN) -> 1006', async () => {
    const [header, payload, signature] = accessToken.split('.');
    const claims = JSON.parse(Buffer.from(payload ?? '', 'base64url').toString());
    claims.scope = 'ROLE_ADMIN USER_MANAGE';
    const forgedPayload = Buffer.from(JSON.stringify(claims)).toString('base64url');

    const res = await request(app)
      .get('/users')
      .set('Authorization', `Bearer ${header}.${forgedPayload}.${signature}`)
      .expect(401);
    expect(res.body.code).toBe(1006);
  });

  it('Introspect: token hợp lệ -> true, chuỗi rác -> false', async () => {
    const valid = await request(app).post('/auth/introspect').send({ token: accessToken }).expect(200);
    expect(valid.body.result.valid).toBe(true);
    const invalid = await request(app).post('/auth/introspect').send({ token: 'abc.def.ghi' }).expect(200);
    expect(invalid.body.result.valid).toBe(false);
  });

  it('Refresh token xoay vòng; dùng lại token cũ -> bị chặn và thu hồi cả chuỗi', async () => {
    const first = await request(app).post('/auth/refresh').set('Cookie', refreshCookie).expect(200);
    const newCookie = getRefreshCookie(first) ?? '';
    expect(first.body.result.token).toBeTruthy();
    expect(newCookie).not.toBe(refreshCookie);

    // Kẻ gian dùng lại refresh token CŨ -> bị chặn
    const reuse = await request(app).post('/auth/refresh').set('Cookie', refreshCookie).expect(401);
    expect(reuse.body.code).toBe(1006);

    // Hệ thống phát hiện bất thường -> token mới nhất cũng bị thu hồi
    await request(app).post('/auth/refresh').set('Cookie', newCookie).expect(401);
  });

  it('Không có cookie refresh -> 1006', async () => {
    const res = await request(app).post('/auth/refresh').expect(401);
    expect(res.body.code).toBe(1006);
  });

  it('Đăng xuất -> access token cũ bị vô hiệu hóa ngay lập tức', async () => {
    const login = await request(app).post('/auth/token').send({ email, password }).expect(200);
    const token = login.body.result.token;
    const cookie = getRefreshCookie(login) ?? '';

    await request(app).post('/auth/logout').set('Authorization', `Bearer ${token}`).set('Cookie', cookie).expect(200);

    const after = await request(app).get('/users/my-info').set('Authorization', `Bearer ${token}`).expect(401);
    expect(after.body.code).toBe(1006);
    await request(app).post('/auth/refresh').set('Cookie', cookie).expect(401);
  });

  it('Đổi mật khẩu: sai mật khẩu hiện tại -> 1023; đúng -> đăng nhập được bằng mật khẩu mới', async () => {
    const login = await request(app).post('/auth/token').send({ email, password }).expect(200);
    const token = login.body.result.token;
    const auth = { Authorization: `Bearer ${token}` };

    const wrong = await request(app)
      .post('/auth/change-password')
      .set(auth)
      .send({ currentPassword: 'khong-dung', newPassword: 'NewSecret456' })
      .expect(400);
    expect(wrong.body.code).toBe(1023);

    const tooShort = await request(app)
      .post('/auth/change-password')
      .set(auth)
      .send({ currentPassword: password, newPassword: '123' })
      .expect(400);
    expect(tooShort.body.code).toBe(1024);

    await request(app)
      .post('/auth/change-password')
      .set(auth)
      .send({ currentPassword: password, newPassword: 'NewSecret456' })
      .expect(200);

    await request(app).post('/auth/token').send({ email, password }).expect(401);
    await request(app).post('/auth/token').send({ email, password: 'NewSecret456' }).expect(200);
  });
});
