import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { closeDatabase } from '../../src/config/database.js';
import { setCryptoClientForTest } from '../../src/modules/crypto/crypto.chain.js';
import { vndToWei } from '../../src/modules/crypto/crypto.rules.js';
import { cleanupTestBooks, cleanupTestUsers, grantRole, TEST_BOOK_PREFIX, uniqueEmail } from '../helpers/test-utils.js';

const PAYER = '0x70997970C51812dc3A010C7d01b50e0d17dc79C8'; // ví test số 1 của Anvil
const txHash = () => `0x${crypto.randomBytes(32).toString('hex')}`;

/**
 * Chain giả lập contract OrderPayment (không cần Anvil): giữ trạng thái thanh toán theo orderKey,
 * ghi lại các lần giải ngân / hoàn tiền để kiểm tra.
 */
function createFakeChain() {
  const payments = new Map();
  const calls = { release: [], refund: [] };
  let failWrites = false;
  return {
    configured: true,
    contractAddress: '0x0165878A594ca255338adfa4d48449f69242Eb8F',
    chainId: 31337,
    calls,
    failNextWrites: (value) => {
      failWrites = value;
    },
    /** Khách trả tiền trên chain (giống MetaMask gửi payOrder thành công) */
    pay(orderKey, amountWei, payer = PAYER) {
      payments.set(orderKey, { status: 'HELD', payer, amountWei, paidAt: Math.floor(Date.now() / 1000), tx: txHash() });
    },
    signQuote: async () => `0x${'ab'.repeat(65)}`,
    getPayment: async (orderKey) =>
      payments.get(orderKey) ?? { status: 'NONE', payer: '0x0000000000000000000000000000000000000000', amountWei: '0', paidAt: 0 },
    findPaidTx: async (orderKey) => payments.get(orderKey)?.tx ?? null,
    release: async (orderKey) => {
      if (failWrites) throw new Error('chain down');
      calls.release.push(orderKey);
      payments.get(orderKey).status = 'RELEASED';
      return { txHash: txHash() };
    },
    refund: async (orderKey, reason) => {
      if (failWrites) throw new Error('chain down');
      calls.refund.push({ orderKey, reason });
      payments.get(orderKey).status = 'REFUNDED';
      return { txHash: txHash() };
    },
  };
}

describe('Thanh toán ETH qua MetaMask (integration, chain giả lập)', () => {
  const app = createApp();
  const password = 'Secret123';
  const auth = (token) => ({ Authorization: `Bearer ${token}` });
  const shipping = { phone: '0912345678', address: '123 Nguyễn Trãi, Hà Nội' };
  let chain;
  let staffToken = '';
  let userToken = '';
  let ethVndRate = 0;

  async function login(email, role) {
    await request(app).post('/auth/register').send({ email, password }).expect(200);
    if (role) await grantRole(email, role);
    return (await request(app).post('/auth/token').send({ email, password }).expect(200)).body.result.token;
  }

  /** Đơn 2 x 64.000 = 128.000 đ */
  async function placeOrder(paymentMethod = 'CRYPTO_ETH') {
    const book = (
      await request(app)
        .post('/books')
        .set(auth(staffToken))
        .send({ title: `${TEST_BOOK_PREFIX} eth ${Date.now()}`, price: 64000, stock: 10 })
        .expect(200)
    ).body.result;
    await request(app).post('/cart').set(auth(userToken)).send({ bookId: book.id, quantity: 2 }).expect(200);
    return (await request(app).post('/orders').set(auth(userToken)).send({ ...shipping, paymentMethod }).expect(200)).body.result;
  }

  const quote = (orderId, token = userToken, payer = PAYER) =>
    request(app).post(`/orders/${orderId}/crypto/quote`).set(auth(token)).send({ payer });
  const confirm = (orderId) => request(app).post(`/orders/${orderId}/crypto/confirm`).set(auth(userToken));
  const setStatus = (orderId, status) =>
    request(app).patch(`/orders/admin/${orderId}/status`).set(auth(staffToken)).send({ status }).expect(200);
  const adminOrder = async (orderId) => (await request(app).get(`/orders/admin/${orderId}`).set(auth(staffToken)).expect(200)).body.result;

  /** Đặt đơn ETH -> báo giá -> trả trên chain -> xác nhận */
  async function paidOrder() {
    const order = await placeOrder();
    const q = (await quote(order.orderId).expect(200)).body.result;
    chain.pay(q.orderKey, q.amountWei);
    const confirmed = (await confirm(order.orderId).expect(200)).body.result;
    return { order: confirmed, q };
  }

  beforeAll(async () => {
    staffToken = await login(uniqueEmail('eth_staff'), 'STAFF');
    userToken = await login(uniqueEmail('eth_user'));
    const adminToken = await login(uniqueEmail('eth_admin'), 'ADMIN');
    ethVndRate = (await request(app).get('/settings').set(auth(adminToken)).expect(200)).body.result.ethVndRate;
  });

  afterEach(() => setCryptoClientForTest(null));

  afterAll(async () => {
    await cleanupTestUsers();
    await cleanupTestBooks();
    await closeDatabase();
  });

  const useFakeChain = () => {
    chain = createFakeChain();
    setCryptoClientForTest(chain);
  };

  it('Đặt đơn ETH -> chờ thanh toán; báo giá đúng tỉ giá trong Cài đặt, trả về giao dịch payOrder cho MetaMask', async () => {
    useFakeChain();
    const order = await placeOrder();
    expect(order).toMatchObject({ paymentMethod: 'CRYPTO_ETH', status: 'PENDING_PAYMENT', paymentStatus: 'PENDING', cryptoPayment: null });

    const q = (await quote(order.orderId, userToken, PAYER.toLowerCase()).expect(200)).body.result;
    const expectedWei = vndToWei(128000, ethVndRate);
    expect(q).toMatchObject({ chainId: 31337, payer: PAYER, totalVnd: 128000, ethVndRate, amountWei: expectedWei.toString() });
    expect(q.tx).toMatchObject({ to: chain.contractAddress, value: `0x${expectedWei.toString(16)}` });
    expect(q.tx.data.startsWith('0x')).toBe(true);
    expect((await adminOrder(order.orderId)).cryptoPayment).toMatchObject({ status: 'QUOTED', payer: PAYER });

    // Chưa trả trên chain -> chưa xác nhận được; admin không được xác nhận đơn khi chưa nhận tiền
    expect((await confirm(order.orderId).expect(409)).body.code).toBe(1703);
    await request(app).patch(`/orders/admin/${order.orderId}/status`).set(auth(staffToken)).send({ status: 'CONFIRMED' }).expect(400);
  });

  it('Không báo giá được: đơn COD, ví sai định dạng, tài khoản nhân viên, chưa cấu hình contract', async () => {
    useFakeChain();
    const cod = await placeOrder('COD');
    expect((await quote(cod.orderId).expect(400)).body.code).toBe(1702);
    const eth = await placeOrder();
    await quote(eth.orderId, userToken, '0x123').expect(400);
    expect((await quote(eth.orderId, staffToken).expect(403)).body.code).toBe(1037);

    setCryptoClientForTest(null); // khi test, chain thật luôn tắt
    expect((await quote(eth.orderId).expect(503)).body.code).toBe(1701);
  });

  it('Trả trên chain -> xác nhận: đơn Đã thanh toán + Đã xác nhận; Hoàn thành -> tự giải ngân cho shop', async () => {
    useFakeChain();
    const { order, q } = await paidOrder();
    expect(order).toMatchObject({ status: 'CONFIRMED', paymentStatus: 'PAID' });
    expect(order.paidAt).toBeTruthy();
    expect(order.cryptoPayment).toMatchObject({ status: 'HELD', payer: PAYER, amountWei: q.amountWei });
    expect(order.cryptoPayment.payTxHash).toMatch(/^0x[0-9a-f]{64}$/);

    // Báo giá lại khi đã trả -> bị từ chối
    expect((await quote(order.orderId).expect(400)).body.code).toBe(1702);

    await setStatus(order.orderId, 'SHIPPING');
    await setStatus(order.orderId, 'COMPLETED');
    expect(chain.calls.release).toEqual([q.orderKey]);
    expect((await adminOrder(order.orderId)).cryptoPayment).toMatchObject({ status: 'RELEASED', lastError: null });
  });

  it('Khách hủy đơn đã trả -> hoàn tiền on-chain về ví khách', async () => {
    useFakeChain();
    const { order, q } = await paidOrder();
    const cancelled = (await request(app).post(`/orders/${order.orderId}/cancel`).set(auth(userToken)).expect(200)).body.result;
    expect(cancelled).toMatchObject({ status: 'CANCELLED', paymentStatus: 'REFUNDED' });
    expect(cancelled.cryptoPayment).toMatchObject({ status: 'REFUNDED', refundReason: 'Đơn hàng bị hủy' });
    expect(chain.calls.refund).toEqual([{ orderKey: q.orderKey, reason: 'Đơn hàng bị hủy' }]);
  });

  it('Khách trả SAU khi đơn đã hủy -> admin đồng bộ thì tự hoàn tiền', async () => {
    useFakeChain();
    const order = await placeOrder();
    const q = (await quote(order.orderId).expect(200)).body.result;
    await request(app).post(`/orders/${order.orderId}/cancel`).set(auth(userToken)).expect(200);
    chain.pay(q.orderKey, q.amountWei); // giao dịch MetaMask được xác nhận sau khi hủy

    const synced = (await request(app).post(`/orders/admin/${order.orderId}/crypto/sync`).set(auth(staffToken)).expect(200)).body.result;
    expect(synced).toMatchObject({ status: 'CANCELLED', paymentStatus: 'REFUNDED' });
    expect(synced.cryptoPayment.status).toBe('REFUNDED');
    expect(chain.calls.refund).toHaveLength(1);
  });

  it('Chain lỗi lúc giải ngân -> đơn vẫn Hoàn thành, lưu lỗi; admin đồng bộ lại thì giải ngân xong', async () => {
    useFakeChain();
    const { order } = await paidOrder();
    await setStatus(order.orderId, 'SHIPPING');
    chain.failNextWrites(true);
    await setStatus(order.orderId, 'COMPLETED');
    const failed = await adminOrder(order.orderId);
    expect(failed.status).toBe('COMPLETED');
    expect(failed.cryptoPayment.status).toBe('HELD');
    expect(failed.cryptoPayment.lastError).toBeTruthy();

    chain.failNextWrites(false);
    await request(app).post(`/orders/admin/${order.orderId}/crypto/sync`).set(auth(userToken)).expect(403);
    const synced = (await request(app).post(`/orders/admin/${order.orderId}/crypto/sync`).set(auth(staffToken)).expect(200)).body.result;
    expect(synced.cryptoPayment).toMatchObject({ status: 'RELEASED', lastError: null });
  });
});
