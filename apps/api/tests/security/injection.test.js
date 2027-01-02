import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { closeDatabase, pool } from '../../src/config/database.js';
import { cleanupTestBooks, cleanupTestUsers, TEST_BOOK_PREFIX } from '../helpers/test-utils.js';
import { bearer, createAccount, PASSWORD } from './helpers.js';

/**
 * Tấn công SQL Injection (OWASP A03:2021 - Injection).
 * Phòng thủ: mọi câu SQL dùng tham số "?" của mysql2 (prepared statement), ORDER BY chỉ lấy từ danh sách trắng,
 * LIKE được escape, dữ liệu vào được zod kiểm tra kiểu trước khi tới DB.
 */
describe('Bảo mật: SQL Injection', () => {
  const app = createApp();
  const marker = `SQLI${Date.now()}`; // ngắn: q tối đa 100 ký tự
  let customer;

  beforeAll(async () => {
    const staff = await createAccount(app, 'sec_sqli_staff', 'STAFF');
    customer = await createAccount(app, 'sec_sqli_user');
    await request(app).post('/books').set(bearer(staff.token)).send({ title: `${TEST_BOOK_PREFIX} ${marker}`, price: 10000, stock: 1 }).expect(200);
  });

  afterAll(async () => {
    await cleanupTestUsers();
    await cleanupTestBooks();
    await closeDatabase();
  });

  const PAYLOADS = [
    "' OR '1'='1",
    "' OR 1=1 -- ",
    "admin'-- ",
    "'; DROP TABLE book; -- ",
    "' UNION SELECT id, email, password FROM `user` -- ",
    '" OR ""="',
  ];

  it.each(PAYLOADS)('Đăng nhập với email = %s -> không đăng nhập được, không lỗi 500', async (payload) => {
    const res = await request(app).post('/auth/token').send({ email: payload, password: 'x' });
    expect([400, 401]).toContain(res.status);
    expect(res.body.result?.token).toBeUndefined();
  });

  it('Email đúng + mật khẩu là chuỗi SQL Injection -> 401 (mật khẩu so bằng bcrypt, không đưa vào SQL)', async () => {
    const res = await request(app).post('/auth/token').send({ email: customer.email, password: "' OR '1'='1" }).expect(401);
    expect(res.body.code).toBe(1006);
  });

  it('Tìm sách: chuỗi tấn công chỉ được coi là chữ cần tìm -> 0 kết quả, không lộ thêm dữ liệu', async () => {
    const normal = await request(app).get('/books').query({ q: marker }).expect(200);
    expect(normal.body.result.totalElements).toBe(1);

    for (const payload of PAYLOADS) {
      const res = await request(app).get('/books').query({ q: `${marker}${payload}` }).expect(200);
      expect(res.body.result.totalElements).toBe(0);
      expect(JSON.stringify(res.body)).not.toMatch(/\$2[aby]\$/); // không lộ hash mật khẩu
    }
  });

  it('Ký tự đại diện của LIKE (% và _) bị escape -> gõ "%" không liệt kê toàn bộ sách', async () => {
    const all = (await request(app).get('/books').expect(200)).body.result.totalElements;
    const percent = (await request(app).get('/books').query({ q: '%' }).expect(200)).body.result.totalElements;
    expect(all).toBeGreaterThan(0);
    expect(percent).toBeLessThan(all);
  });

  it('Sắp xếp (ORDER BY) không nhận câu SQL tự do: giá trị lạ -> dùng mặc định', async () => {
    const res = await request(app).get('/books').query({ sort: 'price; DROP TABLE book' }).expect(200);
    expect(Array.isArray(res.body.result.content)).toBe(true);
  });

  it('Thể loại / mã sách chứa SQL -> 0 kết quả hoặc 404, không lỗi 500', async () => {
    const byCategory = await request(app).get('/books').query({ category: "' OR '1'='1" }).expect(200);
    expect(byCategory.body.result.totalElements).toBe(0);
    const byId = await request(app).get(`/books/${encodeURIComponent("1' OR '1'='1")}`);
    expect([400, 404]).toContain(byId.status);
  });

  it('Đăng ký với họ tên là câu SQL -> lưu nguyên văn như dữ liệu, bảng vẫn còn nguyên', async () => {
    const res = await request(app)
      .post('/auth/register')
      .send({ email: `sec_sqli_name_${Date.now()}@it-test.local`, password: PASSWORD, fullName: "Robert'); DROP TABLE `user`; --" })
      .expect(200);
    expect(res.body.result.fullName).toBe("Robert'); DROP TABLE `user`; --");
    const [[{ n }]] = await pool.query("SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('user', 'book')");
    expect(Number(n)).toBe(2);
  });
});
