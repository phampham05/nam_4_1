import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { closeDatabase } from '../../src/config/database.js';
import { cleanupTestBooks, cleanupTestUsers, loginForToken, TEST_BOOK_PREFIX } from '../helpers/test-utils.js';
import { bearer, createAccount, PASSWORD } from './helpers.js';

/**
 * Tấn công vượt quyền (OWASP A01:2021 - Broken Access Control):
 * - IDOR: đổi mã đơn / mã giỏ hàng trên URL để xem, sửa dữ liệu của người khác
 * - Leo thang đặc quyền: khách gọi API quản trị, tự gán vai trò ADMIN (mass assignment)
 * Phòng thủ: mọi truy vấn dữ liệu cá nhân lọc theo userId lấy từ token (không lấy từ request),
 * RBAC bằng authorize(...), zod loại bỏ trường không khai báo.
 */
describe('Bảo mật: Vượt quyền / IDOR', () => {
  const app = createApp();
  const shipping = { phone: '0912345678', address: '12 Lý Thường Kiệt, Hà Nội' };
  let staff;
  let alice;
  let bob;
  let orderId;
  let cartItemId;

  beforeAll(async () => {
    staff = await createAccount(app, 'sec_ac_staff', 'STAFF');
    alice = await createAccount(app, 'sec_ac_alice');
    bob = await createAccount(app, 'sec_ac_bob');

    const book = (
      await request(app).post('/books').set(bearer(staff.token)).send({ title: `${TEST_BOOK_PREFIX} IDOR`, price: 20000, stock: 10 }).expect(200)
    ).body.result;
    await request(app).post('/cart').set(bearer(alice.token)).send({ bookId: book.id, quantity: 1 }).expect(200);
    orderId = (await request(app).post('/orders').set(bearer(alice.token)).send(shipping).expect(200)).body.result.orderId;

    const cart = (await request(app).post('/cart').set(bearer(alice.token)).send({ bookId: book.id, quantity: 2 }).expect(200)).body.result;
    cartItemId = cart.items[0].id;
  });

  afterAll(async () => {
    await cleanupTestUsers();
    await cleanupTestBooks();
    await closeDatabase();
  });

  it('Bob đổi mã đơn trên URL để xem đơn của Alice -> 404 (không lộ cả việc đơn có tồn tại)', async () => {
    const res = await request(app).get(`/orders/${orderId}`).set(bearer(bob.token)).expect(404);
    expect(res.body.code).toBe(1015);
    expect(JSON.stringify(res.body)).not.toContain(shipping.address);
    // Chính Alice thì xem được
    await request(app).get(`/orders/${orderId}`).set(bearer(alice.token)).expect(200);
  });

  it('Bob không hủy được, không lấy được phiên thanh toán / hóa đơn PDF của đơn Alice', async () => {
    await request(app).post(`/orders/${orderId}/cancel`).set(bearer(bob.token)).expect(404);
    await request(app).get(`/orders/${orderId}/payment-session`).set(bearer(bob.token)).expect(404);
    const invoice = await request(app).get(`/orders/${orderId}/invoice`).set(bearer(bob.token));
    expect(invoice.status).toBe(404);
    expect(invoice.headers['content-type']).not.toContain('application/pdf');
    // Đơn của Alice vẫn nguyên trạng thái
    expect((await request(app).get(`/orders/${orderId}`).set(bearer(alice.token))).body.result.status).toBe('PENDING');
  });

  it('Danh sách "đơn của tôi" của Bob không chứa đơn của Alice', async () => {
    const mine = (await request(app).get('/orders').set(bearer(bob.token)).expect(200)).body.result;
    expect(mine.some((o) => o.orderId === orderId)).toBe(false);
  });

  it('Bob xóa / sửa món trong giỏ của Alice bằng mã món -> 404, giỏ Alice không đổi', async () => {
    await request(app).delete(`/cart/${cartItemId}`).set(bearer(bob.token)).expect(404);
    await request(app).put(`/cart/${cartItemId}`).set(bearer(bob.token)).send({ quantity: 3 }).expect(404);
    const cart = (await request(app).get('/cart').set(bearer(alice.token)).expect(200)).body.result;
    expect(cart.items.find((i) => i.id === cartItemId)?.quantity).toBe(2);
  });

  it.each([
    ['get', '/orders/admin'],
    ['get', '/users'],
    ['get', '/dashboard'],
    ['post', '/books'],
    ['get', '/payments/admin/bank-transactions'],
  ])('Khách gọi API quản trị %s %s -> 403 (1007)', async (method, url) => {
    const res = await request(app)[method](url).set(bearer(alice.token)).send({});
    expect(res.status).toBe(403);
    expect(res.body.code).toBe(1007);
  });

  it('Khách tự đổi trạng thái đơn qua API quản trị -> 403, trạng thái không đổi', async () => {
    await request(app).patch(`/orders/admin/${orderId}/status`).set(bearer(alice.token)).send({ status: 'COMPLETED' }).expect(403);
    expect((await request(app).get(`/orders/${orderId}`).set(bearer(alice.token))).body.result.status).toBe('PENDING');
  });

  it('STAFF không có quyền USER_MANAGE -> không xem / sửa được tài khoản khác', async () => {
    await request(app).get('/users').set(bearer(staff.token)).expect(403);
  });

  it('Mass assignment: đăng ký kèm roles=ADMIN, sửa hồ sơ kèm roles / status -> bị bỏ qua', async () => {
    const email = `sec_ac_mass_${Date.now()}@it-test.local`;
    await request(app).post('/auth/register').send({ email, password: PASSWORD, roles: ['ADMIN'], status: 'ACTIVE' }).expect(200);
    const token = await loginForToken(app, email, PASSWORD); // không bị hỏi 2FA của ADMIN -> chưa thành ADMIN
    await request(app).put('/users/me').set(bearer(token)).send({ roles: ['ADMIN'], email: 'hacker@evil.com' }).expect(200);

    const fresh = await loginForToken(app, email, PASSWORD);
    const me = (await request(app).get('/users/my-info').set(bearer(fresh)).expect(200)).body.result;
    expect(me.email).toBe(email);
    expect(me.roles.map((r) => r.name ?? r)).not.toContain('ADMIN');
    await request(app).get('/users').set(bearer(fresh)).expect(403);
  });
});
