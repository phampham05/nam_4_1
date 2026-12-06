import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { closeDatabase, pool } from '../../src/config/database.js';
import { cleanupTestBooks, cleanupTestUsers, grantRole, TEST_BOOK_PREFIX, uniqueEmail } from '../helpers/test-utils.js';

/**
 * Integration test Giai đoạn 3A: Đơn hàng, thanh toán COD / VietQR, hóa đơn PDF.
 * Đơn do test tạo (của tài khoản @it-test.local) bị xóa sau khi chạy; 30 đơn có sẵn không bị đụng tới.
 */
describe('Orders (integration)', () => {
  const app = createApp();
  const password = 'Secret123';
  const auth = (token) => ({ Authorization: `Bearer ${token}` });
  const shipping = { phone: '0912345678', address: '123 Nguyễn Trãi, Quận 1, TP.HCM' };
  const staffEmail = uniqueEmail('order_staff');
  let staffToken = '';
  let userToken = '';
  let otherToken = '';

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

  const stockOf = async (bookId) => (await request(app).get(`/books/${bookId}`).expect(200)).body.result.stock;
  const addToCart = (token, bookId, quantity) =>
    request(app).post('/cart').set(auth(token)).send({ bookId, quantity }).expect(200);
  const placeOrder = (token, body = {}) => request(app).post('/orders').set(auth(token)).send({ ...shipping, ...body });
  const setStatus = (id, status) => request(app).patch(`/orders/admin/${id}/status`).set(auth(staffToken)).send({ status });

  /** Đọc response nhị phân (PDF) thành Buffer */
  const binary = (res, callback) => {
    const chunks = [];
    res.on('data', (chunk) => chunks.push(chunk));
    res.on('end', () => callback(null, Buffer.concat(chunks)));
  };
  const sha256 = (buffer) => crypto.createHash('sha256').update(buffer).digest('hex');

  beforeAll(async () => {
    staffToken = await login(staffEmail, 'STAFF');
    userToken = await login(uniqueEmail('order_user'));
    otherToken = await login(uniqueEmail('order_other'));
  });

  afterAll(async () => {
    await cleanupTestUsers(); // xóa đơn test trước (khóa ngoại), rồi mới xóa sách test
    await cleanupTestBooks();
    await closeDatabase();
  });

  it('Giỏ trống -> 1013; sai số điện thoại -> 400', async () => {
    expect((await placeOrder(userToken).expect(400)).body.code).toBe(1013);
    const book = await createBook('order validate', 10000, 5);
    await addToCart(userToken, book.id, 1);
    expect((await placeOrder(userToken, { phone: '123' }).expect(400)).body.message).toBe('Invalid Vietnamese phone number');
    await request(app).delete('/cart/clear').set(auth(userToken)).expect(200);
  });

  it('Đặt hàng COD: trừ kho, xóa giỏ, tính tiền theo giá trên hệ thống (bỏ qua giá client gửi)', async () => {
    const x = await createBook('order X', 50000, 5);
    const y = await createBook('order Y', 30000, 10);
    await addToCart(userToken, x.id, 1);
    await addToCart(userToken, y.id, 2);

    const order = (await placeOrder(userToken, { totalPrice: 1, status: 'COMPLETED' }).expect(200)).body.result;
    expect(order).toMatchObject({
      status: 'PENDING',
      paymentMethod: 'COD',
      paymentStatus: 'UNPAID',
      totalPrice: 110000,
      itemCount: 3,
      canCancel: true,
      paymentSession: null,
    });
    expect(order.orderCode).toMatch(/^DH-[0-9A-F]{8}$/);
    expect(order.items).toHaveLength(2);
    expect(await stockOf(x.id)).toBe(4);
    expect(await stockOf(y.id)).toBe(8);

    const cart = (await request(app).get('/cart').set(auth(userToken)).expect(200)).body.result;
    expect(cart.items).toHaveLength(0);

    const mine = (await request(app).get('/orders').set(auth(userToken)).expect(200)).body.result;
    expect(mine.map((o) => o.orderId)).toContain(order.orderId);
  });

  it('IDOR: người khác không xem / hủy / tải hóa đơn được đơn của tôi (404)', async () => {
    const book = await createBook('order idor', 10000, 5);
    await addToCart(userToken, book.id, 1);
    const order = (await placeOrder(userToken).expect(200)).body.result;

    expect((await request(app).get(`/orders/${order.orderId}`).set(auth(otherToken)).expect(404)).body.code).toBe(1015);
    await request(app).post(`/orders/${order.orderId}/cancel`).set(auth(otherToken)).expect(404);
    await request(app).get(`/orders/${order.orderId}/invoice`).set(auth(otherToken)).expect(404);
    const otherList = (await request(app).get('/orders').set(auth(otherToken)).expect(200)).body.result;
    expect(otherList).toHaveLength(0);

    // Khách thường không vào được API quản trị
    await request(app).get('/orders/admin').set(auth(userToken)).expect(403);
    await setStatus(order.orderId, 'CONFIRMED').set(auth(userToken)).expect(403);
  });

  it('Khách hủy đơn -> hoàn kho; đơn đã hủy không hủy lại được', async () => {
    const book = await createBook('order cancel', 20000, 6);
    await addToCart(userToken, book.id, 3);
    const order = (await placeOrder(userToken).expect(200)).body.result;
    expect(await stockOf(book.id)).toBe(3);

    const cancelled = (await request(app).post(`/orders/${order.orderId}/cancel`).set(auth(userToken)).expect(200)).body.result;
    expect(cancelled).toMatchObject({ status: 'CANCELLED', paymentStatus: 'UNPAID', canCancel: false });
    expect(await stockOf(book.id)).toBe(6);

    expect((await request(app).post(`/orders/${order.orderId}/cancel`).set(auth(userToken)).expect(400)).body.code).toBe(1028);
  });

  it('Admin đổi trạng thái đúng luồng; không nhảy cóc; COD giao xong -> đã thu tiền', async () => {
    const book = await createBook('order flow', 15000, 5);
    await addToCart(userToken, book.id, 1);
    const { orderId } = (await placeOrder(userToken).expect(200)).body.result;

    expect((await setStatus(orderId, 'COMPLETED').expect(400)).body.code).toBe(1030);
    expect((await setStatus(orderId, 'DONE').expect(400)).body.code).toBe(1029);

    expect((await setStatus(orderId, 'CONFIRMED').expect(200)).body.result.nextStatuses).toEqual(['SHIPPING', 'CANCELLED']);
    await setStatus(orderId, 'SHIPPING').expect(200);
    // Đang giao: khách không hủy được nữa
    expect((await request(app).post(`/orders/${orderId}/cancel`).set(auth(userToken)).expect(400)).body.code).toBe(1028);

    const done = (await setStatus(orderId, 'COMPLETED').expect(200)).body.result;
    expect(done).toMatchObject({ status: 'COMPLETED', paymentStatus: 'PAID', nextStatuses: [] });
    expect(done.paidAt).toBeTruthy();
    expect((await request(app).post(`/orders/admin/${orderId}/confirm-payment`).set(auth(staffToken)).expect(400)).body.code).toBe(1017);
  });

  it('Chuyển khoản VietQR: có mã QR, phải xác nhận đã nhận tiền rồi mới xác nhận đơn', async () => {
    const book = await createBook('order bank', 45000, 5);
    await addToCart(userToken, book.id, 2);
    const order = (await placeOrder(userToken, { paymentMethod: 'BANK_TRANSFER' }).expect(200)).body.result;

    expect(order).toMatchObject({ status: 'PENDING_PAYMENT', paymentStatus: 'PENDING', paymentReference: order.orderCode });
    const session = order.paymentSession;
    expect(session).toMatchObject({ provider: 'MANUAL_BANK_QR', status: 'PENDING', amount: 90000, reference: order.orderCode });
    const qr = new URL(session.qrUrl);
    expect(qr.hostname).toBe('img.vietqr.io');
    expect(qr.searchParams.get('amount')).toBe('90000');
    expect(qr.searchParams.get('addInfo')).toBe(order.orderCode);

    // Mở lại trang thanh toán khi mã còn hạn -> dùng lại mã cũ
    const again = (await request(app).get(`/orders/${order.orderId}/payment-session`).set(auth(userToken)).expect(200)).body.result;
    expect(again.paymentSession.sessionId).toBe(session.sessionId);

    // Chưa nhận tiền -> không được xác nhận đơn
    expect((await setStatus(order.orderId, 'CONFIRMED').expect(400)).body.code).toBe(1030);

    const paid = (await request(app).post(`/orders/admin/${order.orderId}/confirm-payment`).set(auth(staffToken)).expect(200)).body.result;
    expect(paid).toMatchObject({ status: 'CONFIRMED', paymentStatus: 'PAID' });
    expect(paid.paymentSession).toMatchObject({ status: 'SUCCEEDED', providerTransactionId: `MANUAL:${staffEmail}` });
    expect((await request(app).post(`/orders/admin/${order.orderId}/confirm-payment`).set(auth(staffToken)).expect(400)).body.code).toBe(1017);

    // Hủy đơn đã thanh toán -> hoàn tiền + hoàn kho
    const refunded = (await setStatus(order.orderId, 'CANCELLED').expect(200)).body.result;
    expect(refunded).toMatchObject({ status: 'CANCELLED', paymentStatus: 'REFUNDED' });
    expect(await stockOf(book.id)).toBe(5);
  });

  it('Mã QR hết hạn -> mở lại trang thanh toán sẽ tạo mã mới', async () => {
    const book = await createBook('order expire', 12000, 5);
    await addToCart(userToken, book.id, 1);
    const order = (await placeOrder(userToken, { paymentMethod: 'BANK_TRANSFER' }).expect(200)).body.result;
    await pool.query('UPDATE payment_session SET expires_at = DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 MINUTE) WHERE id = UUID_TO_BIN(?)', [
      order.paymentSession.sessionId,
    ]);

    const renewed = (await request(app).get(`/orders/${order.orderId}/payment-session`).set(auth(userToken)).expect(200)).body.result;
    expect(renewed.paymentSession.sessionId).not.toBe(order.paymentSession.sessionId);
    expect(renewed.paymentSession.status).toBe('PENDING');
    const [[old]] = await pool.query('SELECT status FROM payment_session WHERE id = UUID_TO_BIN(?)', [order.paymentSession.sessionId]);
    expect(old.status).toBe('EXPIRED');

    // Không phải đơn chuyển khoản -> không xác nhận thanh toán kiểu này
    const codBook = await createBook('order cod confirm', 12000, 5);
    await addToCart(userToken, codBook.id, 1);
    const cod = (await placeOrder(userToken).expect(200)).body.result;
    expect((await request(app).post(`/orders/admin/${cod.orderId}/confirm-payment`).set(auth(staffToken)).expect(400)).body.code).toBe(1018);
  });

  it('2 người cùng mua cuốn cuối cùng -> chỉ 1 người thành công, người kia giữ nguyên giỏ', async () => {
    const book = await createBook('order last copy', 99000, 1);
    await addToCart(userToken, book.id, 1);
    await addToCart(otherToken, book.id, 1);

    const results = await Promise.all([placeOrder(userToken), placeOrder(otherToken)]);
    const statuses = results.map((r) => r.status).sort();
    expect(statuses).toEqual([200, 400]);
    expect(results.find((r) => r.status === 400).body.code).toBe(1011);
    expect(await stockOf(book.id)).toBe(0);

    // Người thất bại: transaction bị rollback -> giỏ hàng vẫn còn sách
    const loserToken = results[0].status === 400 ? userToken : otherToken;
    const loserCart = (await request(app).get('/cart').set(auth(loserToken)).expect(200)).body.result;
    expect(loserCart.items).toHaveLength(1);
    expect(loserCart.items[0].availableStock).toBe(0);
    await request(app).delete('/cart/clear').set(auth(loserToken)).expect(200);
  });

  it('Sách trong giỏ bị xóa trước khi đặt -> 1012, không tạo đơn', async () => {
    const book = await createBook('order removed', 10000, 5);
    await addToCart(otherToken, book.id, 1);
    await request(app).delete(`/books/${book.id}`).set(auth(staffToken)).expect(200);
    expect((await placeOrder(otherToken).expect(404)).body.code).toBe(1012);
    await request(app).delete('/cart/clear').set(auth(otherToken)).expect(200);
  });

  it('Hóa đơn PDF: đúng định dạng, tải nhiều lần vẫn giống hệt nhau (cùng SHA-256)', async () => {
    const book = await createBook('order invoice Sách Tiếng Việt', 76000, 5);
    await addToCart(userToken, book.id, 2);
    const { orderId, orderCode } = (await placeOrder(userToken).expect(200)).body.result;

    const first = await request(app).get(`/orders/${orderId}/invoice`).set(auth(userToken)).buffer(true).parse(binary).expect(200);
    expect(first.headers['content-type']).toBe('application/pdf');
    expect(first.headers['content-disposition']).toBe(`inline; filename="hoa-don-${orderCode}.pdf"`);
    expect(first.body.subarray(0, 5).toString()).toBe('%PDF-');

    const second = await request(app).get(`/orders/${orderId}/invoice`).set(auth(userToken)).buffer(true).parse(binary).expect(200);
    expect(sha256(second.body)).toBe(sha256(first.body));

    const admin = await request(app)
      .get(`/orders/admin/${orderId}/invoice?download=1`)
      .set(auth(staffToken))
      .buffer(true)
      .parse(binary)
      .expect(200);
    expect(admin.headers['content-disposition']).toMatch(/^attachment;/);
    expect(sha256(admin.body)).toBe(sha256(first.body));
  });

  it('Admin: tìm đơn theo mã, lọc theo trạng thái, xem số liệu', async () => {
    const book = await createBook('order search', 10000, 5);
    await addToCart(userToken, book.id, 1);
    const { orderId, orderCode } = (await placeOrder(userToken).expect(200)).body.result;

    const found = (await request(app).get(`/orders/admin?q=${orderCode}`).set(auth(staffToken)).expect(200)).body.result;
    expect(found.content.map((o) => o.orderId)).toContain(orderId);
    expect(found).toHaveProperty('totalPages');

    const pending = (await request(app).get('/orders/admin?status=PENDING&size=100').set(auth(staffToken)).expect(200)).body.result;
    expect(pending.content.every((o) => o.status === 'PENDING')).toBe(true);

    const detail = (await request(app).get(`/orders/admin/${orderId}`).set(auth(staffToken)).expect(200)).body.result;
    expect(detail.customerEmail).toMatch(/@it-test\.local$/);

    const stats = (await request(app).get('/orders/admin/stats').set(auth(staffToken)).expect(200)).body.result;
    expect(stats.totalOrders).toBeGreaterThanOrEqual(30); // 30 đơn có sẵn + đơn test
    expect(stats).toHaveProperty('revenue');
  });
});
