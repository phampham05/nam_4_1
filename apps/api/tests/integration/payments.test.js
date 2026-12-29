import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { closeDatabase, pool } from '../../src/config/database.js';
import { setSepayConfigForTest } from '../../src/modules/payments/payment.service.js';
import { signSepayPayload } from '../../src/modules/payments/sepay-signature.js';
import { cleanupTestBooks, cleanupTestUsers, grantRole, TEST_BOOK_PREFIX, TEST_TXN_MARK, uniqueEmail } from '../helpers/test-utils.js';

/**
 * Integration test Giai đoạn 7B: webhook SePay tự xác nhận đơn chuyển khoản VietQR.
 * Dùng cấu hình SePay riêng của test (không đọc .env); giao dịch giả có nội dung chứa ITTEST -> bị xóa sau khi chạy.
 */
describe('Webhook SePay (integration)', () => {
  const app = createApp();
  const password = 'Secret123';
  const secret = 'it-test-sepay-secret';
  const shopAccount = '0123499999';
  const auth = (token) => ({ Authorization: `Bearer ${token}` });
  const shipping = { phone: '0912345678', address: '123 Nguyễn Trãi, Hà Nội' };
  let staffToken = '';
  let userToken = '';

  async function login(email, role) {
    await request(app).post('/auth/register').send({ email, password }).expect(200);
    if (role) await grantRole(email, role);
    return (await request(app).post('/auth/token').send({ email, password }).expect(200)).body.result.token;
  }

  /** Đơn chuyển khoản 2 x 64.000 = 128.000 đ */
  async function placeBankOrder() {
    const book = (
      await request(app)
        .post('/books')
        .set(auth(staffToken))
        .send({ title: `${TEST_BOOK_PREFIX} sepay ${Date.now()}`, price: 64000, stock: 10 })
        .expect(200)
    ).body.result;
    await request(app).post('/cart').set(auth(userToken)).send({ bookId: book.id, quantity: 2 }).expect(200);
    const order = (await request(app).post('/orders').set(auth(userToken)).send({ ...shipping, paymentMethod: 'BANK_TRANSFER' }).expect(200)).body.result;
    expect(order).toMatchObject({ status: 'PENDING_PAYMENT', totalPrice: 128000 });
    return order;
  }

  const txnId = () => crypto.randomInt(1_000_000_000, 2_000_000_000);
  const payloadFor = (order, extra = {}) => ({
    id: txnId(),
    gateway: 'MBBank',
    transactionDate: '2026-12-29 14:02:37',
    accountNumber: shopAccount,
    code: null,
    content: `${order.orderCode.replace('-', '')} ${TEST_TXN_MARK} chuyen tien`,
    transferType: 'in',
    transferAmount: 128000,
    accumulated: 0,
    referenceCode: 'FT26363000001',
    description: '',
    ...extra,
  });

  /** Gửi webhook đã ký HMAC giống SePay (key khác -> chữ ký sai) */
  function sendWebhook(payload, { key = secret, timestamp = Math.floor(Date.now() / 1000) } = {}) {
    const body = JSON.stringify(payload);
    return request(app)
      .post('/payments/sepay/webhook')
      .set('Content-Type', 'application/json')
      .set('X-SePay-Timestamp', String(timestamp))
      .set('X-SePay-Signature', `sha256=${signSepayPayload(key, String(timestamp), Buffer.from(body))}`)
      .send(body);
  }

  const orderOf = async (orderId) => (await request(app).get(`/orders/${orderId}`).set(auth(userToken)).expect(200)).body.result;
  const txnRows = async (providerId) =>
    (await pool.query('SELECT result, BIN_TO_UUID(order_id) AS order_id FROM bank_transaction WHERE provider_txn_id = ?', [String(providerId)]))[0];

  beforeAll(async () => {
    setSepayConfigForTest({ auth: 'hmac', secret, toleranceSeconds: 300, accountNumber: shopAccount });
    staffToken = await login(uniqueEmail('sepay_staff'), 'STAFF');
    userToken = await login(uniqueEmail('sepay_user'));
  });

  afterAll(async () => {
    setSepayConfigForTest(null);
    await cleanupTestUsers();
    await cleanupTestBooks();
    await closeDatabase();
  });

  it('Đúng mã đơn + đủ tiền -> đơn tự chuyển Đã thanh toán + Đã xác nhận; trả đúng {"success": true}', async () => {
    const order = await placeBankOrder();
    const payload = payloadFor(order);
    const res = await sendWebhook(payload).expect(200);
    expect(res.body).toEqual({ success: true });
    expect(res.headers['x-bank-txn-result']).toBe('MATCHED');

    const after = await orderOf(order.orderId);
    expect(after).toMatchObject({ status: 'CONFIRMED', paymentStatus: 'PAID' });
    expect(after.paidAt).toBeTruthy();
    expect(await txnRows(payload.id)).toEqual([{ result: 'MATCHED', order_id: order.orderId }]);

    // SePay gửi lại đúng giao dịch đó -> không xử lý lần 2, vẫn báo thành công
    const again = await sendWebhook(payload).expect(200);
    expect(again.headers['x-bank-txn-result']).toBe('DUPLICATE');
    expect(await txnRows(payload.id)).toHaveLength(1);
    // Giao dịch MỚI cho đơn đã trả (khách chuyển 2 lần) -> ghi ALREADY_PAID để admin hoàn tiền
    expect((await sendWebhook(payloadFor(order)).expect(200)).headers['x-bank-txn-result']).toBe('ALREADY_PAID');
  });

  it('Thiếu / thừa tiền -> đơn vẫn Chờ thanh toán, giao dịch được ghi lại cho admin xử lý tay', async () => {
    const order = await placeBankOrder();
    for (const amount of [100000, 150000]) {
      const res = await sendWebhook(payloadFor(order, { transferAmount: amount })).expect(200);
      expect(res.headers['x-bank-txn-result']).toBe('AMOUNT_MISMATCH');
    }
    expect(await orderOf(order.orderId)).toMatchObject({ status: 'PENDING_PAYMENT', paymentStatus: 'PENDING' });

    // Admin vẫn xác nhận tay được như cũ
    await request(app).post(`/orders/admin/${order.orderId}/confirm-payment`).set(auth(staffToken)).expect(200);
    expect(await orderOf(order.orderId)).toMatchObject({ status: 'CONFIRMED', paymentStatus: 'PAID' });
  });

  it('Sai chữ ký / timestamp cũ (replay) / sai dữ liệu -> từ chối, đơn không đổi', async () => {
    const order = await placeBankOrder();
    const payload = payloadFor(order);
    expect((await sendWebhook(payload, { key: 'secret-gia-mao' }).expect(401)).body).toEqual({ success: false, message: 'Unauthorized' });
    await sendWebhook(payload, { timestamp: Math.floor(Date.now() / 1000) - 3600 }).expect(401);
    await request(app).post('/payments/sepay/webhook').send(payload).expect(401); // không có chữ ký
    await sendWebhook({ ...payload, transferType: 'refund' }).expect(400);

    expect(await orderOf(order.orderId)).toMatchObject({ status: 'PENDING_PAYMENT', paymentStatus: 'PENDING' });
    expect(await txnRows(payload.id)).toHaveLength(0);
  });

  it('Không đối chiếu được: sai tài khoản nhận, không có mã, mã không tồn tại, tiền ra, đơn đã hủy', async () => {
    const order = await placeBankOrder();
    const result = async (extra) => (await sendWebhook(payloadFor(order, extra)).expect(200)).headers['x-bank-txn-result'];

    expect(await result({ accountNumber: '9999999999' })).toBe('WRONG_ACCOUNT');
    expect(await result({ content: `${TEST_TXN_MARK} chuyen tien mua sach` })).toBe('NO_ORDER_CODE');
    expect(await result({ content: `DH00000000 ${TEST_TXN_MARK}` })).toBe('ORDER_NOT_FOUND');
    expect(await result({ transferType: 'out' })).toBe('OUTGOING');
    expect(await orderOf(order.orderId)).toMatchObject({ status: 'PENDING_PAYMENT' });

    await request(app).post(`/orders/${order.orderId}/cancel`).set(auth(userToken)).expect(200);
    expect(await result({})).toBe('ORDER_CLOSED');
  });

  it('Admin xem danh sách giao dịch (lọc theo kết quả, tìm theo mã đơn); khách không xem được', async () => {
    const order = await placeBankOrder();
    await sendWebhook(payloadFor(order, { transferAmount: 1000 })).expect(200);

    const list = (
      await request(app)
        .get('/payments/admin/bank-transactions')
        .query({ result: 'AMOUNT_MISMATCH', q: order.orderCode })
        .set(auth(staffToken))
        .expect(200)
    ).body.result;
    expect(list.totalElements).toBe(1);
    expect(list.content[0]).toMatchObject({ orderId: order.orderId, orderCode: order.orderCode, amount: 1000, orderTotal: 128000, result: 'AMOUNT_MISMATCH' });
    expect(list.webhookConfigured).toBe(true);

    await request(app).get('/payments/admin/bank-transactions').set(auth(userToken)).expect(403);
    await request(app).get('/payments/admin/bank-transactions').expect(401);
  });
});
