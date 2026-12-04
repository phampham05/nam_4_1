import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { closeDatabase } from '../../src/config/database.js';
import { cleanupTestBooks, cleanupTestUsers, grantRole, TEST_BOOK_PREFIX, uniqueEmail } from '../helpers/test-utils.js';

describe('GET /books/stats (integration)', () => {
  const app = createApp();
  const password = 'Secret123';
  let staffToken = '';
  let userToken = '';
  const auth = (token) => ({ Authorization: `Bearer ${token}` });

  async function login(email, role) {
    await request(app).post('/auth/register').send({ email, password }).expect(200);
    if (role) await grantRole(email, role);
    return (await request(app).post('/auth/token').send({ email, password }).expect(200)).body.result.token;
  }

  beforeAll(async () => {
    staffToken = await login(uniqueEmail('stats_staff'), 'STAFF');
    userToken = await login(uniqueEmail('stats_user'));
  });

  afterAll(async () => {
    await cleanupTestBooks();
    await cleanupTestUsers();
    await closeDatabase();
  });

  it('Số liệu thay đổi đúng khi thêm sách hết hàng / sắp hết / xóa mềm', async () => {
    const before = (await request(app).get('/books/stats').set(auth(staffToken)).expect(200)).body.result;
    expect(before.totalBooks).toBeGreaterThanOrEqual(19);

    const add = (title, stock, price) =>
      request(app).post('/books').set(auth(staffToken)).send({ title: `${TEST_BOOK_PREFIX} ${title}`, price, stock }).expect(200);
    await add('het hang', 0, 10000);
    const low = (await add('sap het', 3, 20000)).body.result;
    await request(app).delete(`/books/${low.id}`).set(auth(staffToken)).expect(200);

    const after = (await request(app).get('/books/stats').set(auth(staffToken)).expect(200)).body.result;
    expect(after.totalBooks).toBe(before.totalBooks + 1);
    expect(after.outOfStock).toBe(before.outOfStock + 1);
    expect(after.lowStock).toBe(before.lowStock);
    expect(after.deletedBooks).toBe(before.deletedBooks + 1);
    expect(after.inventoryValue).toBe(before.inventoryValue);
  });

  it('USER thường không xem được thống kê', async () => {
    await request(app).get('/books/stats').set(auth(userToken)).expect(403);
    await request(app).get('/books/stats').expect(401);
  });
});
