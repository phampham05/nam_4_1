import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { closeDatabase } from '../../src/config/database.js';
import { env } from '../../src/config/env.js';
import { cleanupTestUsers, uniqueEmail } from '../helpers/test-utils.js';
import { bearer, PASSWORD, refreshCookieOf } from './helpers.js';

/**
 * Tấn công JWT / phiên đăng nhập (OWASP A07:2021 - Identification and Authentication Failures).
 * Kẻ tấn công có 1 access token hợp lệ của khách, tìm cách sửa nó thành ADMIN.
 * Phòng thủ: chỉ chấp nhận HS512 + đúng issuer + còn hạn; token đăng xuất vào danh sách chặn;
 * refresh token xoay vòng, dùng lại token cũ -> thu hồi cả chuỗi.
 */
describe('Bảo mật: JWT bị sửa / giả mạo', () => {
  const app = createApp();
  const email = uniqueEmail('sec_jwt');
  let token;
  let payload;

  const b64url = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
  const probe = (t) => request(app).get('/orders/admin').set(bearer(t)); // API chỉ ADMIN / STAFF mới vào được
  const ADMIN_SCOPE = 'ROLE_ADMIN ORDER_MANAGE USER_MANAGE';

  beforeAll(async () => {
    await request(app).post('/auth/register').send({ email, password: PASSWORD }).expect(200);
    token = (await request(app).post('/auth/token').send({ email, password: PASSWORD, area: 'shop' }).expect(200)).body.result.token;
    payload = jwt.decode(token);
  });

  afterAll(async () => {
    await cleanupTestUsers();
    await closeDatabase();
  });

  it('Token gốc của khách: vào được API của mình, bị chặn ở API quản trị (403)', async () => {
    await request(app).get('/users/my-info').set(bearer(token)).expect(200);
    expect((await probe(token).expect(403)).body.code).toBe(1007);
  });

  it('"alg": "none" (bỏ chữ ký) -> 401', async () => {
    const forged = `${b64url({ alg: 'none', typ: 'JWT' })}.${b64url({ ...payload, scope: ADMIN_SCOPE })}.`;
    expect((await probe(forged).expect(401)).body.code).toBe(1006);
  });

  it('Sửa payload thành ROLE_ADMIN nhưng giữ chữ ký cũ -> 401', async () => {
    const [header, , signature] = token.split('.');
    const forged = `${header}.${b64url({ ...payload, scope: ADMIN_SCOPE })}.${signature}`;
    await probe(forged).expect(401);
  });

  it('Tự ký bằng khóa đoán mò -> 401', async () => {
    const forged = jwt.sign({ ...payload, scope: ADMIN_SCOPE }, 'secret', { algorithm: 'HS512' });
    await probe(forged).expect(401);
  });

  it('Hạ thuật toán xuống HS256 (dù đúng khóa) -> 401: server chỉ nhận HS512', async () => {
    const forged = jwt.sign({ ...payload, scope: ADMIN_SCOPE }, env.JWT_SECRET, { algorithm: 'HS256' });
    await probe(forged).expect(401);
  });

  it('Token hết hạn hoặc sai issuer (dù đúng khóa, đúng thuật toán) -> 401', async () => {
    const now = Math.floor(Date.now() / 1000);
    const expired = jwt.sign({ ...payload, iat: now - 3600, exp: now - 60 }, env.JWT_SECRET, { algorithm: 'HS512' });
    const wrongIssuer = jwt.sign({ ...payload, iss: 'evil.com', jti: crypto.randomUUID() }, env.JWT_SECRET, { algorithm: 'HS512' });
    await request(app).get('/users/my-info').set(bearer(expired)).expect(401);
    await request(app).get('/users/my-info').set(bearer(wrongIssuer)).expect(401);
  });

  it('Token rác / thiếu "Bearer" / để trống -> 401, không lỗi 500', async () => {
    await request(app).get('/users/my-info').set('Authorization', 'Bearer abc.def.ghi').expect(401);
    await request(app).get('/users/my-info').set('Authorization', token).expect(401);
    await request(app).get('/users/my-info').set('Authorization', 'Bearer ').expect(401);
  });

  it('Đăng xuất -> access token cũ bị chặn ngay (dù chưa hết 15 phút)', async () => {
    const t = (await request(app).post('/auth/token').send({ email, password: PASSWORD, area: 'shop' }).expect(200)).body.result.token;
    await request(app).get('/users/my-info').set(bearer(t)).expect(200);
    await request(app).post('/auth/logout').set(bearer(t)).expect(200);
    await request(app).get('/users/my-info').set(bearer(t)).expect(401);
  });

  it('Refresh token bị đánh cắp rồi dùng lại sau khi đã xoay vòng -> thu hồi toàn bộ phiên', async () => {
    const login = await request(app).post('/auth/token').send({ email, password: PASSWORD, area: 'shop' }).expect(200);
    const stolen = refreshCookieOf(login).split(';')[0];

    const rotated = await request(app).post('/auth/refresh').set('Cookie', stolen).expect(200);
    const fresh = refreshCookieOf(rotated).split(';')[0];

    await request(app).post('/auth/refresh').set('Cookie', stolen).expect(401); // kẻ gian dùng lại token cũ
    await request(app).post('/auth/refresh').set('Cookie', fresh).expect(401); // -> token mới của nạn nhân cũng bị thu hồi
  });
});
