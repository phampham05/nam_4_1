import fs from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { closeDatabase } from '../../src/config/database.js';
import { UPLOAD_ROOT } from '../../src/config/env.js';
import { cleanupTestUsers } from '../helpers/test-utils.js';
import { bearer, createAccount } from './helpers.js';

/**
 * Cấu hình bảo mật và dữ liệu đầu vào độc hại (OWASP A05 Security Misconfiguration, A03 XSS, A04 Insecure Design).
 * - Header bảo mật (helmet), ẩn công nghệ server
 * - Đọc file ngoài thư mục ảnh (path traversal), file độc đổi đuôi thành ảnh
 * - Body quá lớn / JSON hỏng không làm sập server, không lộ stack trace
 * - Prototype pollution, XSS lưu trữ: dữ liệu trả về dạng JSON, không bao giờ là HTML
 */
describe('Bảo mật: Header, file và dữ liệu đầu vào', () => {
  const app = createApp();
  let staff;
  let customer;
  const savedFiles = [];

  beforeAll(async () => {
    staff = await createAccount(app, 'sec_input_staff', 'STAFF');
    customer = await createAccount(app, 'sec_input_user');
  });

  afterAll(async () => {
    savedFiles.forEach((f) => fs.rmSync(path.join(UPLOAD_ROOT, f), { force: true }));
    await cleanupTestUsers();
    await closeDatabase();
  });

  it('Header bảo mật có đủ, không lộ "X-Powered-By: Express"', async () => {
    const res = await request(app).get('/health').expect(200);
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(res.headers['referrer-policy']).toBe('no-referrer');
    expect(res.headers['cross-origin-opener-policy']).toBe('same-origin');
    // Dev không gửi HSTS (tránh ép https cho mọi dự án ở localhost); production có (helmet mặc định)
    expect(res.headers['strict-transport-security']).toBeUndefined();
  });

  it.each(['/uploads/../.env', '/uploads/..%2f..%2f.env', '/uploads/%2e%2e/%2e%2e/package.json', '/uploads/.env', '/uploads/books/../../src/config/env.js'])(
    'Path traversal %s -> không đọc được file ngoài thư mục ảnh',
    async (url) => {
      const res = await request(app).get(url);
      expect([400, 403, 404]).toContain(res.status);
      expect(res.text).not.toMatch(/JWT_SECRET|DB_PASSWORD|"dependencies"/);
    },
  );

  it('Upload file HTML / script đổi đuôi .png -> từ chối (kiểm tra magic bytes, không tin đuôi file)', async () => {
    const html = Buffer.from('<html><script>alert(document.cookie)</script></html>');
    const res = await request(app)
      .post('/books/upload-image')
      .set(bearer(staff.token))
      .attach('file', html, { filename: 'bia.png', contentType: 'image/png' })
      .expect(400);
    expect(res.body.code).toBe(1452);
  });

  it('Tên file upload dạng "../../evil.png" -> server đặt tên ngẫu nhiên, không ghi ra ngoài thư mục', async () => {
    const png = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7a6a0f80000000049454e44ae426082', 'hex');
    const res = await request(app).post('/books/upload-image').set(bearer(staff.token)).attach('file', png, '../../evil.png').expect(200);
    const { publicId, url } = res.body.result;
    savedFiles.push(publicId);
    expect(publicId).toMatch(/^books\/[0-9a-f-]{36}\.png$/);
    expect(url).not.toContain('evil');
    expect(fs.existsSync(path.resolve(UPLOAD_ROOT, '..', '..', 'evil.png'))).toBe(false);
  });

  it('Khách không upload được ảnh (chỉ người có quyền BOOK_MANAGE)', async () => {
    const png = Buffer.from('89504e470d0a1a0a', 'hex');
    await request(app).post('/books/upload-image').set(bearer(customer.token)).attach('file', png, 'a.png').expect(403);
  });

  it('Body JSON > 1MB -> 400 gọn gàng (chống làm đầy RAM), server vẫn chạy', async () => {
    const res = await request(app)
      .post('/auth/register')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ email: 'a@it-test.local', password: 'Secret123', fullName: 'x'.repeat(1.2 * 1024 * 1024) }))
      .expect(400);
    expect(res.body).toEqual({ code: 1010, message: 'Request body is too large' });
    await request(app).get('/health').expect(200);
  });

  it('JSON sai cú pháp -> 400, chỉ có { code, message }, không lộ stack trace / đường dẫn file', async () => {
    const res = await request(app).post('/auth/token').set('Content-Type', 'application/json').send('{"email": "a@b.c", ').expect(400);
    expect(Object.keys(res.body).sort()).toEqual(['code', 'message']);
    expect(res.text).not.toMatch(/at \w+ \(|node_modules|\/src\//);
  });

  it('Prototype pollution qua JSON ("__proto__") không làm nhiễm Object.prototype', async () => {
    await request(app)
      .post('/auth/token')
      .set('Content-Type', 'application/json')
      .send('{"email":"x@it-test.local","password":"Secret123","__proto__":{"polluted":"yes"},"constructor":{"prototype":{"polluted2":"yes"}}}');
    expect({}.polluted).toBeUndefined();
    expect({}.polluted2).toBeUndefined();
  });

  it('XSS lưu trữ: họ tên chứa <script> được lưu nguyên văn, trả về dạng JSON (không phải HTML)', async () => {
    const xss = '<script>alert(document.cookie)</script><img src=x onerror=alert(1)>';
    const res = await request(app).put('/users/me').set(bearer(customer.token)).send({ fullName: xss }).expect(200);
    expect(res.headers['content-type']).toMatch(/^application\/json/);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    const me = await request(app).get('/users/my-info').set(bearer(customer.token)).expect(200);
    expect(me.body.result.fullName).toBe(xss); // React hiển thị dạng chữ -> xem test web security/xss.test.jsx
  });

  it('Route không tồn tại -> 404 chuẩn (1404), không lộ danh sách route', async () => {
    const res = await request(app).get('/admin/.git/config').expect(404);
    expect(res.body).toEqual({ code: 1404, message: 'Resource not found' });
  });
});
