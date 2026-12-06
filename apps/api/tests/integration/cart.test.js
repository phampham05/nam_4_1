import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { closeDatabase } from '../../src/config/database.js';
import { cleanupTestBooks, cleanupTestUsers, grantRole, TEST_BOOK_PREFIX, uniqueEmail } from '../helpers/test-utils.js';

/**
 * Integration test Giai đoạn 3A: Giỏ hàng (giống CartController.java).
 * Sách test có tên "[IT-TEST] ...", tài khoản test có đuôi @it-test.local -> tự dọn sau khi chạy.
 */
describe('Cart (integration)', () => {
  const app = createApp();
  const password = 'Secret123';
  const auth = (token) => ({ Authorization: `Bearer ${token}` });
  let staffToken = '';
  let userToken = '';
  let otherToken = '';
  let bookA;
  let bookB;

  async function login(email, role) {
    await request(app).post('/auth/register').send({ email, password }).expect(200);
    if (role) await grantRole(email, role);
    return (await request(app).post('/auth/token').send({ email, password }).expect(200)).body.result.token;
  }

  const createBook = async (name, price, stock) =>
    (
      await request(app)
        .post('/books')
        .set(auth(staffToken))
        .send({ title: `${TEST_BOOK_PREFIX} ${name}`, price, stock })
        .expect(200)
    ).body.result;

  const addToCart = (token, bookId, quantity) => request(app).post('/cart').set(auth(token)).send({ bookId, quantity });

  beforeAll(async () => {
    staffToken = await login(uniqueEmail('cart_staff'), 'STAFF');
    userToken = await login(uniqueEmail('cart_user'));
    otherToken = await login(uniqueEmail('cart_other'));
    bookA = await createBook('cart A', 50000, 3);
    bookB = await createBook('cart B', 20000, 10);
  });

  afterAll(async () => {
    await cleanupTestUsers();
    await cleanupTestBooks();
    await closeDatabase();
  });

  it('Chưa đăng nhập -> 401', async () => {
    const res = await request(app).get('/cart').expect(401);
    expect(res.body.code).toBe(1006);
  });

  it('Thêm sách: cộng dồn số lượng, tính đúng tổng tiền; vượt tồn kho -> 1011', async () => {
    await addToCart(userToken, bookA.id, 2).expect(200);
    const merged = (await addToCart(userToken, bookA.id, 1).expect(200)).body.result;
    expect(merged.items).toHaveLength(1);
    expect(merged.items[0]).toMatchObject({ bookId: bookA.id, quantity: 3, unitPrice: 50000, lineTotal: 150000, availableStock: 3 });

    const cart = (await addToCart(userToken, bookB.id, 2).expect(200)).body.result;
    expect(cart).toMatchObject({ totalItems: 2, totalQuantity: 5, totalPrice: 190000 });

    const over = await addToCart(userToken, bookA.id, 1).expect(400);
    expect(over.body.code).toBe(1011);
  });

  it('Sách không tồn tại / đã xóa -> 1012; số lượng 0 -> 1019', async () => {
    const missing = await addToCart(userToken, '00000000-0000-0000-0000-000000000000', 1).expect(404);
    expect(missing.body.code).toBe(1012);

    const deleted = await createBook('cart deleted', 10000, 5);
    await request(app).delete(`/books/${deleted.id}`).set(auth(staffToken)).expect(200);
    expect((await addToCart(userToken, deleted.id, 1).expect(404)).body.code).toBe(1012);

    expect((await addToCart(userToken, bookB.id, 0).expect(400)).body.code).toBe(1019);
  });

  it('Đổi số lượng / xóa 1 dòng; giá hiển thị theo giá MỚI của sách', async () => {
    const cart = (await request(app).get('/cart').set(auth(userToken)).expect(200)).body.result;
    const lineB = cart.items.find((i) => i.bookId === bookB.id);

    const updated = (await request(app).put(`/cart/${lineB.id}`).set(auth(userToken)).send({ quantity: 4 }).expect(200)).body.result;
    expect(updated.items.find((i) => i.id === lineB.id).quantity).toBe(4);
    expect((await request(app).put(`/cart/${lineB.id}`).set(auth(userToken)).send({ quantity: 11 }).expect(400)).body.code).toBe(1011);

    await request(app).put(`/books/${bookB.id}`).set(auth(staffToken)).send({ title: bookB.title, price: 25000, stock: 10 }).expect(200);
    const repriced = (await request(app).get('/cart').set(auth(userToken)).expect(200)).body.result;
    expect(repriced.items.find((i) => i.id === lineB.id)).toMatchObject({ unitPrice: 25000, lineTotal: 100000 });

    const afterDelete = (await request(app).delete(`/cart/${lineB.id}`).set(auth(userToken)).expect(200)).body.result;
    expect(afterDelete.items.map((i) => i.bookId)).toEqual([bookA.id]);
  });

  it('IDOR: người khác KHÔNG xem / sửa / xóa được dòng trong giỏ của tôi', async () => {
    const mine = (await request(app).get('/cart').set(auth(userToken)).expect(200)).body.result.items[0];

    const otherCart = (await request(app).get('/cart').set(auth(otherToken)).expect(200)).body.result;
    expect(otherCart.items).toHaveLength(0);

    expect((await request(app).put(`/cart/${mine.id}`).set(auth(otherToken)).send({ quantity: 1 }).expect(404)).body.code).toBe(1014);
    expect((await request(app).delete(`/cart/${mine.id}`).set(auth(otherToken)).expect(404)).body.code).toBe(1014);

    const still = (await request(app).get('/cart').set(auth(userToken)).expect(200)).body.result.items[0];
    expect(still.quantity).toBe(mine.quantity);
  });

  it('Xóa hết giỏ hàng', async () => {
    const res = await request(app).delete('/cart/clear').set(auth(userToken)).expect(200);
    expect(res.body.result).toEqual({ items: [], totalItems: 0, totalQuantity: 0, totalPrice: 0 });
  });
});
