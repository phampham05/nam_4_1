import fs from 'node:fs/promises';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { closeDatabase } from '../../src/config/database.js';
import { UPLOAD_ROOT } from '../../src/config/env.js';
import {
  cleanupTestBooks,
  cleanupTestUsers,
  grantRole,
  TEST_BOOK_PREFIX,
  uniqueEmail,
} from '../helpers/test-utils.js';

/**
 * Integration test Giai đoạn 2A: module Sách (11 chức năng phía server).
 * Sách do test tạo có tên bắt đầu bằng "[IT-TEST]" và bị xóa hẳn sau khi chạy.
 * Yêu cầu: đã chạy `npm run db:migrate` (có cột description, deleted_at và role STAFF).
 */
describe('Books (integration)', () => {
  const app = createApp();
  const password = 'Secret123';
  const SEED_BOOK_ID = '019df0df-1210-7197-aaf8-deda0bc1d161'; // "Đắc Nhân Tâm" trong bookstore.sql
  const uploadedFiles = [];
  let staffToken = '';
  let userToken = '';

  const auth = (token) => ({ Authorization: `Bearer ${token}` });
  const newBook = (name, extra = {}) => ({
    title: `${TEST_BOOK_PREFIX} ${name}`,
    author: 'Tác Giả Test',
    category: 'Test',
    price: 50000,
    stock: 7,
    rating: 4,
    description: 'Sách dùng cho kiểm thử',
    ...extra,
  });

  async function createBook(name, extra) {
    const res = await request(app).post('/books').set(auth(staffToken)).send(newBook(name, extra)).expect(200);
    return res.body.result;
  }

  async function login(email, role) {
    await request(app).post('/auth/register').send({ email, password }).expect(200);
    if (role) await grantRole(email, role);
    const res = await request(app).post('/auth/token').send({ email, password }).expect(200);
    return res.body.result.token;
  }

  beforeAll(async () => {
    staffToken = await login(uniqueEmail('book_staff'), 'STAFF');
    userToken = await login(uniqueEmail('book_user'));
  });

  afterAll(async () => {
    await cleanupTestBooks();
    await cleanupTestUsers();
    for (const file of uploadedFiles) await fs.rm(file, { force: true });
    await closeDatabase();
  });

  // ---------- 1. Phân trang + 6. Tìm kiếm (công khai, giữ định dạng bản Java) ----------

  it('Phân trang: đúng cấu trúc BookPageResponse của bản Java', async () => {
    const res = await request(app).get('/books?page=0&size=5').expect(200);
    const page = res.body.result;
    expect(page.content).toHaveLength(5);
    expect(page.page).toBe(0);
    expect(page.size).toBe(5);
    expect(page.totalElements).toBeGreaterThanOrEqual(19);
    expect(page.totalPages).toBe(Math.ceil(page.totalElements / 5));
    expect(Object.keys(page.content[0])).toEqual(
      expect.arrayContaining(['id', 'title', 'author', 'category', 'price', 'rating', 'stock', 'image']),
    );
    expect(typeof page.content[0].price).toBe('number');
  });

  it('Tìm kiếm theo tên sách và sắp xếp theo giá', async () => {
    const found = await request(app).get('/books').query({ q: 'nhân tâm' }).expect(200);
    expect(found.body.result.content.map((b) => b.title)).toContain('Đắc Nhân Tâm');

    const sorted = await request(app).get('/books?sort=price_asc&size=100').expect(200);
    const prices = sorted.body.result.content.map((b) => b.price);
    expect(prices).toEqual([...prices].sort((a, b) => a - b));
  });

  it('SQL Injection / ký tự đặc biệt trong ô tìm kiếm -> không lỗi, không lộ dữ liệu', async () => {
    const res = await request(app).get('/books').query({ q: "' OR 1=1 -- %_" }).expect(200);
    expect(res.body.result.content).toHaveLength(0);
  });

  // ---------- 4. Xem chi tiết ----------

  it('Xem chi tiết sách có sẵn; id sai -> 404 (1012)', async () => {
    const res = await request(app).get(`/books/${SEED_BOOK_ID}`).expect(200);
    expect(res.body.result.title).toBe('Đắc Nhân Tâm');

    const notFound = await request(app).get('/books/khong-phai-uuid').expect(404);
    expect(notFound.body.code).toBe(1012);
  });

  // ---------- Phân quyền ----------

  it('Chưa đăng nhập -> 401; USER thường -> 403; STAFF (có BOOK_MANAGE) -> được thêm', async () => {
    await request(app).post('/books').send(newBook('khong token')).expect(401);
    await request(app).post('/books').set(auth(userToken)).send(newBook('user thuong')).expect(403);
    const created = await createBook('staff them');
    expect(created.title).toBe(`${TEST_BOOK_PREFIX} staff them`);
  });

  // ---------- 2. Thêm + 3. Sửa ----------

  it('Thêm sách: dữ liệu sai -> 400; field lạ (id) bị bỏ qua', async () => {
    const bad = await request(app).post('/books').set(auth(staffToken)).send(newBook('gia am', { price: -5 })).expect(400);
    expect(bad.body.code).toBe(1001);

    const fakeId = '00000000-0000-4000-8000-000000000000';
    const res = await request(app).post('/books').set(auth(staffToken)).send({ ...newBook('id gia'), id: fakeId }).expect(200);
    expect(res.body.result.id).not.toBe(fakeId);
  });

  it('Sửa sách -> dữ liệu được cập nhật', async () => {
    const book = await createBook('truoc khi sua');
    const res = await request(app)
      .put(`/books/${book.id}`)
      .set(auth(staffToken))
      .send(newBook('sau khi sua', { price: 99000, stock: 3 }))
      .expect(200);
    expect(res.body.result).toMatchObject({ title: `${TEST_BOOK_PREFIX} sau khi sua`, price: 99000, stock: 3 });
  });

  // ---------- 7. Sao chép ----------

  it('Sao chép 1 sách: tên thêm "(Bản sao)", tồn kho = 0, id mới', async () => {
    const book = await createBook('goc');
    const res = await request(app).post(`/books/${book.id}/copy`).set(auth(staffToken)).expect(200);
    expect(res.body.result.id).not.toBe(book.id);
    expect(res.body.result.title).toBe(`${TEST_BOOK_PREFIX} goc (Bản sao)`);
    expect(res.body.result.stock).toBe(0);
    expect(res.body.result.price).toBe(book.price);
  });

  it('Sao chép nhiều sách', async () => {
    const a = await createBook('copy A');
    const b = await createBook('copy B');
    const res = await request(app).post('/books/bulk-copy').set(auth(staffToken)).send({ ids: [a.id, b.id] }).expect(200);
    expect(res.body.result).toHaveLength(2);
  });

  // ---------- 5. Xóa mềm 1 / nhiều + thùng rác + khôi phục ----------

  it('Xóa mềm -> khách không thấy nữa, nằm trong thùng rác, khôi phục được', async () => {
    const book = await createBook('xoa mem');
    await request(app).delete(`/books/${book.id}`).set(auth(staffToken)).expect(200);

    await request(app).get(`/books/${book.id}`).expect(404);
    const list = await request(app).get('/books').query({ q: 'xoa mem', size: 100 }).expect(200);
    expect(list.body.result.content.map((b) => b.id)).not.toContain(book.id);

    const trash = await request(app).get('/books/trash?size=100').set(auth(staffToken)).expect(200);
    const inTrash = trash.body.result.content.find((b) => b.id === book.id);
    expect(inTrash.deletedAt).toBeTruthy();

    await request(app).post(`/books/${book.id}/restore`).set(auth(staffToken)).expect(200);
    await request(app).get(`/books/${book.id}`).expect(200);
  });

  it('Xóa nhiều sách + khôi phục nhiều sách', async () => {
    const a = await createBook('bulk A');
    const b = await createBook('bulk B');
    const del = await request(app).post('/books/bulk-delete').set(auth(staffToken)).send({ ids: [a.id, b.id] }).expect(200);
    expect(del.body.result.deleted).toBe(2);

    const restore = await request(app).post('/books/bulk-restore').set(auth(staffToken)).send({ ids: [a.id, b.id] }).expect(200);
    expect(restore.body.result.restored).toBe(2);
  });

  it('USER thường không được xóa sách', async () => {
    await request(app).delete(`/books/${SEED_BOOK_ID}`).set(auth(userToken)).expect(403);
    await request(app).get(`/books/${SEED_BOOK_ID}`).expect(200);
  });

  // ---------- 8. Export ----------

  it('Export JSON / XML / Excel theo danh sách id', async () => {
    const book = await createBook('export');

    const json = await request(app).get(`/books/export?format=json&ids=${book.id}`).set(auth(staffToken)).expect(200);
    expect(json.headers['content-disposition']).toMatch(/attachment; filename="books-\d+\.json"/);
    const parsed = JSON.parse(Buffer.isBuffer(json.body) ? json.body.toString() : json.text);
    expect(parsed.books).toHaveLength(1);
    expect(parsed.books[0].title).toBe(book.title);

    const xml = await request(app).get(`/books/export?format=xml&ids=${book.id}`).set(auth(staffToken)).expect(200);
    expect(xml.text).toContain('<book>');

    const xlsx = await request(app).get(`/books/export?format=xlsx&ids=${book.id}`).set(auth(staffToken)).expect(200);
    expect(xlsx.headers['content-type']).toContain('spreadsheetml');

    await request(app).get('/books/export?format=json').set(auth(userToken)).expect(403);
  });

  // ---------- 8. Import (xem trước -> lưu) ----------

  it('Import: xem trước báo đúng dòng thêm / sửa / lỗi; còn lỗi thì không cho lưu', async () => {
    const existing = await createBook('import update');
    const file = Buffer.from(
      JSON.stringify([
        { title: `${TEST_BOOK_PREFIX} import moi`, price: 12000, stock: 2 },
        { id: existing.id, title: `${TEST_BOOK_PREFIX} import da sua`, price: 34000 },
        { title: `${TEST_BOOK_PREFIX} import loi`, price: -1 },
      ]),
    );

    const preview = await request(app)
      .post('/books/import/preview')
      .set(auth(staffToken))
      .attach('file', file, 'books.json')
      .expect(200);
    expect(preview.body.result).toMatchObject({ total: 3, valid: 2, invalid: 1, toCreate: 1, toUpdate: 1 });
    expect(preview.body.result.rows[2].row).toBe(3);
    expect(preview.body.result.rows[2].errors[0]).toMatch(/price/);

    const rejected = await request(app).post('/books/import').set(auth(staffToken)).attach('file', file, 'books.json').expect(400);
    expect(rejected.body.code).toBe(1451);
    const unchanged = await request(app).get(`/books/${existing.id}`).expect(200);
    expect(unchanged.body.result.title).toBe(existing.title);
  });

  it('Import file hợp lệ -> thêm mới + cập nhật trong 1 lần', async () => {
    const existing = await createBook('import ok');
    const file = Buffer.from(
      JSON.stringify({
        books: [
          { title: `${TEST_BOOK_PREFIX} import ok moi`, price: 15000 },
          { id: existing.id, title: `${TEST_BOOK_PREFIX} import ok da sua`, price: 25000, stock: 9 },
        ],
      }),
    );

    const res = await request(app).post('/books/import').set(auth(staffToken)).attach('file', file, 'books.json').expect(200);
    expect(res.body.result).toMatchObject({ created: 1, updated: 1 });

    const updated = await request(app).get(`/books/${existing.id}`).expect(200);
    expect(updated.body.result).toMatchObject({ title: `${TEST_BOOK_PREFIX} import ok da sua`, price: 25000, stock: 9 });
  });

  it('Import file sai định dạng -> 1450', async () => {
    const res = await request(app)
      .post('/books/import/preview')
      .set(auth(staffToken))
      .attach('file', Buffer.from('a,b,c'), 'books.csv')
      .expect(400);
    expect(res.body.code).toBe(1450);
  });

  // ---------- Upload ảnh bìa ----------

  it('Upload ảnh PNG -> lưu được và xem được qua đường dẫn /uploads', async () => {
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
      'base64',
    );
    const res = await request(app).post('/books/upload-image').set(auth(staffToken)).attach('file', png, 'bia.png').expect(200);
    const { url, originalFilename } = res.body.result;
    expect(url).toMatch(/\/uploads\/books\/[0-9a-f-]+\.png$/);
    expect(originalFilename).toBe('bia.png');
    uploadedFiles.push(path.join(UPLOAD_ROOT, 'books', path.basename(url)));

    const image = await request(app).get(new URL(url).pathname).expect(200);
    expect(image.headers['content-type']).toBe('image/png');
  });

  it('Upload file giả mạo ảnh (script đổi đuôi .png) -> 1452', async () => {
    const res = await request(app)
      .post('/books/upload-image')
      .set(auth(staffToken))
      .attach('file', Buffer.from('<script>alert(1)</script>'), 'hack.png')
      .expect(400);
    expect(res.body.code).toBe(1452);
  });
});
