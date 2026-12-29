import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { AppError } from '../../src/common/errors/app-error.js';
import { closeDatabase, pool } from '../../src/config/database.js';
import { orderKeyOf, setChainClientForTest } from '../../src/modules/invoices/invoice.chain.js';
import { cleanupTestBooks, cleanupTestUsers, grantRole, TEST_BOOK_PREFIX, uniqueEmail } from '../helpers/test-utils.js';

/**
 * Integration test Giai đoạn 5B: hóa đơn điện tử trên blockchain.
 * Dùng MySQL thật + "chain giả lập" trong bộ nhớ (cùng quy tắc với contract InvoiceRegistry),
 * nên KHÔNG cần bật Anvil và không ghi dữ liệu rác lên chain thật.
 */
function createFakeChain() {
  const invoices = new Map();
  let block = 100;
  let down = false;
  const ensureUp = () => {
    if (down) throw new AppError('CHAIN_UNAVAILABLE');
  };
  const txHash = () => `0x${(block += 1).toString(16).padStart(64, '0')}`;
  return {
    configured: true,
    contractAddress: `0x${'5'.repeat(40)}`,
    chainId: 31337,
    invoices,
    setDown(value) {
      down = value;
    },
    async getInvoice(key) {
      ensureUp();
      const inv = invoices.get(key);
      return inv
        ? { exists: true, ...inv }
        : { exists: false, pdfHash: '0'.repeat(64), totalAmount: 0, issuedAt: null, revokedAt: null, revokeReason: null };
    },
    async verify(key, hash) {
      ensureUp();
      const inv = invoices.get(key);
      if (!inv) return 'NOT_FOUND';
      if (inv.pdfHash !== hash) return 'HASH_MISMATCH';
      return inv.revokedAt ? 'REVOKED' : 'VALID';
    },
    async issue(key, hash, amount) {
      ensureUp();
      if (invoices.has(key)) throw new AppError('INVOICE_CHAIN_CONFLICT');
      const hashOfTx = txHash();
      const issuedAt = new Date();
      invoices.set(key, { pdfHash: hash, totalAmount: Number(amount), issuedAt, revokedAt: null, revokeReason: null });
      return { txHash: hashOfTx, blockNumber: block, issuedAt };
    },
    async revoke(key, reason) {
      ensureUp();
      const inv = invoices.get(key);
      if (!inv) throw new AppError('INVOICE_NOT_REVOCABLE');
      if (inv.revokedAt) throw new AppError('INVOICE_ALREADY_REVOKED');
      const hashOfTx = txHash();
      inv.revokedAt = new Date();
      inv.revokeReason = reason;
      return { txHash: hashOfTx, blockNumber: block, revokedAt: inv.revokedAt };
    },
    async findIssueTx() {
      return null;
    },
  };
}

describe('Hóa đơn điện tử trên blockchain (integration)', () => {
  const app = createApp();
  const chain = createFakeChain();
  const password = 'Secret123';
  const auth = (token) => ({ Authorization: `Bearer ${token}` });
  const shipping = { phone: '0987654321', address: '45 Lý Thường Kiệt, Hoàn Kiếm, Hà Nội' };
  const userEmail = uniqueEmail('invoice_user');
  let staffToken = '';
  let adminToken = '';
  let userToken = '';

  const binary = (res, callback) => {
    const chunks = [];
    res.on('data', (chunk) => chunks.push(chunk));
    res.on('end', () => callback(null, Buffer.concat(chunks)));
  };
  const sha256 = (buffer) => crypto.createHash('sha256').update(buffer).digest('hex');

  async function login(email, role) {
    await request(app).post('/auth/register').send({ email, password }).expect(200);
    if (role) await grantRole(email, role);
    return (await request(app).post('/auth/token').send({ email, password }).expect(200)).body.result.token;
  }

  const setStatus = (id, status) => request(app).patch(`/orders/admin/${id}/status`).set(auth(staffToken)).send({ status });
  const blockchainOf = async (id) => (await request(app).get(`/orders/admin/${id}/blockchain`).set(auth(staffToken)).expect(200)).body.result;
  const downloadPdf = async (id, token = userToken) =>
    (await request(app).get(`/orders/${id}/invoice`).set(auth(token)).buffer(true).parse(binary).expect(200)).body;

  /** Tạo 1 đơn COD (đang PENDING) gồm 2 cuốn sách test */
  async function placeOrder() {
    const book = (
      await request(app)
        .post('/books')
        .set(auth(staffToken))
        .send({ title: `${TEST_BOOK_PREFIX} invoice ${Date.now()}`, price: 64000, stock: 10 })
        .expect(200)
    ).body.result;
    await request(app).post('/cart').set(auth(userToken)).send({ bookId: book.id, quantity: 2 }).expect(200);
    return (await request(app).post('/orders').set(auth(userToken)).send(shipping).expect(200)).body.result;
  }

  async function completeOrder(orderId) {
    await setStatus(orderId, 'CONFIRMED').expect(200);
    await setStatus(orderId, 'SHIPPING').expect(200);
    return (await setStatus(orderId, 'COMPLETED').expect(200)).body.result;
  }

  beforeAll(async () => {
    setChainClientForTest(chain);
    staffToken = await login(uniqueEmail('invoice_staff'), 'STAFF');
    adminToken = await login(uniqueEmail('invoice_admin'), 'ADMIN');
    userToken = await login(userEmail);
  });

  beforeEach(() => chain.setDown(false));

  afterAll(async () => {
    setChainClientForTest(null);
    await cleanupTestUsers();
    await cleanupTestBooks();
    await closeDatabase();
  });

  it('Đơn hoàn thành -> tự tạo hóa đơn bản chốt và ghi lên chain (mã băm khớp file khách tải về)', async () => {
    const order = await placeOrder();

    // Chưa hoàn thành: chưa có hóa đơn trên chain, không phát hành được
    const before = await blockchainOf(order.orderId);
    expect(before).toMatchObject({ invoice: null, canIssue: false, canRetry: false, canRevoke: false });
    expect((await request(app).post(`/orders/admin/${order.orderId}/blockchain/issue`).set(auth(staffToken)).expect(400)).body.code).toBe(1461);
    const draftPdf = await downloadPdf(order.orderId);

    const done = await completeOrder(order.orderId);
    expect(done.status).toBe('COMPLETED');

    const { invoice, canRevoke, chain: info } = await blockchainOf(order.orderId);
    expect(invoice).toMatchObject({ status: 'ISSUED', orderCode: order.orderCode, totalAmount: 128000, lastError: null });
    expect(invoice.txHash).toMatch(/^0x[0-9a-f]{64}$/);
    expect(invoice.verifyUrl).toMatch(new RegExp(`/verify/${order.orderCode}$`));
    expect(canRevoke).toBe(false); // STAFF không có quyền thu hồi (least privilege)
    expect((await request(app).get(`/orders/admin/${order.orderId}/blockchain`).set(auth(adminToken)).expect(200)).body.result.canRevoke).toBe(true);
    expect(info).toMatchObject({ configured: true, chainId: 31337 });

    // File khách + admin tải về = đúng bản chốt (giống nhau từng byte, khớp mã băm trên chain)
    const pdf = await downloadPdf(order.orderId);
    const adminPdf = (
      await request(app).get(`/orders/admin/${order.orderId}/invoice`).set(auth(staffToken)).buffer(true).parse(binary).expect(200)
    ).body;
    expect(sha256(pdf)).toBe(invoice.pdfSha256);
    expect(sha256(adminPdf)).toBe(invoice.pdfSha256);
    expect(sha256(await downloadPdf(order.orderId))).toBe(invoice.pdfSha256);
    expect(sha256(draftPdf)).not.toBe(invoice.pdfSha256); // bản nháp lúc chưa hoàn thành khác bản chốt

    const onChain = chain.invoices.get(orderKeyOf(order.orderCode));
    expect(onChain).toMatchObject({ pdfHash: invoice.pdfSha256, totalAmount: 128000 });
  });

  it('Xác thực công khai (không đăng nhập): đúng file -> VALID, file bị sửa -> HASH_MISMATCH; không lộ thông tin cá nhân', async () => {
    const order = await placeOrder();
    await completeOrder(order.orderId);
    const hash = sha256(await downloadPdf(order.orderId));

    const lookup = (await request(app).get(`/invoices/verify/${order.orderCode.toLowerCase()}`).expect(200)).body.result;
    expect(lookup).toMatchObject({ orderCode: order.orderCode, status: 'ISSUED', totalAmount: 128000, pdfSha256: hash });
    expect(lookup.txHash).toMatch(/^0x/);
    const raw = JSON.stringify(lookup);
    for (const secret of [shipping.phone, shipping.address, userEmail]) expect(raw).not.toContain(secret);

    // Có mã đơn
    const ok = (await request(app).post('/invoices/verify').send({ orderCode: order.orderCode, pdfSha256: hash }).expect(200)).body.result;
    expect(ok.status).toBe('VALID');
    // Không có mã đơn -> tự tìm theo mã băm
    expect((await request(app).post('/invoices/verify').send({ pdfSha256: hash.toUpperCase() }).expect(200)).body.result).toMatchObject({
      status: 'VALID',
      orderCode: order.orderCode,
    });
    // File bị sửa (mã băm khác)
    const tampered = sha256(Buffer.from('file da bi chinh sua'));
    expect((await request(app).post('/invoices/verify').send({ orderCode: order.orderCode, pdfSha256: tampered }).expect(200)).body.result.status).toBe(
      'HASH_MISMATCH',
    );
    expect((await request(app).post('/invoices/verify').send({ pdfSha256: tampered }).expect(200)).body.result.status).toBe('NOT_FOUND');
    expect((await request(app).get('/invoices/verify/DH-00000000').expect(200)).body.result.status).toBe('NOT_FOUND');

    // Dữ liệu sai định dạng
    expect((await request(app).post('/invoices/verify').send({ pdfSha256: 'abc' }).expect(400)).body.code).toBe(1001);
    expect((await request(app).get('/invoices/verify/DROP%20TABLE').expect(400)).body.code).toBe(1001);
    expect((await request(app).get(`/invoices/verify/${order.orderCode}`).expect(200)).headers['cache-control']).toBe('no-store');
  });

  it('Thu hồi: CHỈ ADMIN; ghi thêm giao dịch thu hồi, đơn vẫn Hoàn thành, tra cứu thấy REVOKED + lý do', async () => {
    const order = await placeOrder();
    await completeOrder(order.orderId);
    const hash = sha256(await downloadPdf(order.orderId));
    const revokeUrl = `/orders/admin/${order.orderId}/blockchain/revoke`;

    // Khách hàng và STAFF đều bị chặn (least privilege); lý do bắt buộc, tối đa 200 byte
    await request(app).post(revokeUrl).set(auth(userToken)).send({ reason: 'Tự thu hồi' }).expect(403);
    expect((await request(app).post(revokeUrl).set(auth(staffToken)).send({ reason: 'Nhân viên thu hồi' }).expect(403)).body.code).toBe(1007);
    expect((await request(app).post(revokeUrl).set(auth(adminToken)).send({}).expect(400)).body.code).toBe(1001);
    expect((await request(app).post(revokeUrl).set(auth(adminToken)).send({ reason: 'ữ'.repeat(70) }).expect(400)).body.code).toBe(1001);

    const result = (await request(app).post(revokeUrl).set(auth(adminToken)).send({ reason: 'Khách trả hàng, đã hoàn tiền' }).expect(200)).body.result;
    expect(result.invoice).toMatchObject({ status: 'REVOKED', revokeReason: 'Khách trả hàng, đã hoàn tiền' });
    expect(result.invoice.revokeTxHash).toMatch(/^0x/);
    expect(result.canRevoke).toBe(false);

    const orderNow = (await request(app).get(`/orders/admin/${order.orderId}`).set(auth(staffToken)).expect(200)).body.result;
    expect(orderNow.status).toBe('COMPLETED');

    const verified = (await request(app).post('/invoices/verify').send({ orderCode: order.orderCode, pdfSha256: hash }).expect(200)).body.result;
    expect(verified).toMatchObject({ status: 'REVOKED', revokeReason: 'Khách trả hàng, đã hoàn tiền' });
    expect(verified.revokedAt).toBeTruthy();

    expect((await request(app).post(revokeUrl).set(auth(adminToken)).send({ reason: 'Lần hai' }).expect(400)).body.code).toBe(1463);
  });

  it('Chain tắt: đơn vẫn hoàn thành bình thường, hóa đơn chờ ghi (PENDING) -> bật chain lên rồi Thử lại', async () => {
    const order = await placeOrder();
    chain.setDown(true);
    expect((await completeOrder(order.orderId)).status).toBe('COMPLETED');

    const pending = await blockchainOf(order.orderId);
    expect(pending.invoice).toMatchObject({ status: 'PENDING', txHash: null, attempts: 1 });
    expect(pending.invoice.lastError).toContain('1502');
    expect(pending).toMatchObject({ canRetry: true, canRevoke: false });
    // Chưa ghi lên chain thì không thu hồi được
    expect((await request(app).post(`/orders/admin/${order.orderId}/blockchain/revoke`).set(auth(adminToken)).send({ reason: 'Thử' }).expect(400)).body.code).toBe(1462);

    chain.setDown(false);
    expect((await request(app).get(`/invoices/verify/${order.orderCode}`).expect(200)).body.result.status).toBe('PENDING');

    const retried = (await request(app).post(`/orders/admin/${order.orderId}/blockchain/issue`).set(auth(staffToken)).expect(200)).body.result;
    expect(retried.invoice).toMatchObject({ status: 'ISSUED', lastError: null, attempts: 2 });
    // Bấm lại lần nữa -> không ghi trùng
    const again = (await request(app).post(`/orders/admin/${order.orderId}/blockchain/issue`).set(auth(staffToken)).expect(200)).body.result;
    expect(again.invoice.txHash).toBe(retried.invoice.txHash);

    // Chain tắt khi tra cứu công khai -> 503
    chain.setDown(true);
    expect((await request(app).get(`/invoices/verify/${order.orderCode}`).expect(503)).body.code).toBe(1502);
  });

  it('Đơn hoàn thành từ trước khi có tính năng này -> nút "Phát hành lên chain" (phát hành bù)', async () => {
    const order = await placeOrder();
    await completeOrder(order.orderId);
    // Giả lập đơn cũ: xóa hóa đơn bản chốt trong DB và trên chain giả lập
    await pool.query('DELETE FROM invoice_blockchain WHERE order_id = UUID_TO_BIN(?)', [order.orderId]);
    chain.invoices.delete(orderKeyOf(order.orderCode));

    expect(await blockchainOf(order.orderId)).toMatchObject({ invoice: null, canIssue: true });
    expect((await request(app).post(`/orders/admin/${order.orderId}/blockchain/revoke`).set(auth(adminToken)).send({ reason: 'Thử' }).expect(404)).body.code).toBe(1460);

    const issued = (await request(app).post(`/orders/admin/${order.orderId}/blockchain/issue`).set(auth(staffToken)).expect(200)).body.result;
    expect(issued).toMatchObject({ canIssue: false, canRevoke: false }); // STAFF bấm phát hành, không có quyền thu hồi
    expect(issued.invoice.status).toBe('ISSUED');
    expect(sha256(await downloadPdf(order.orderId))).toBe(issued.invoice.pdfSha256);
  });

  it('Chain đã có hóa đơn KHÁC cho cùng mã đơn -> không ghi đè, báo lỗi 1464 để admin kiểm tra', async () => {
    const order = await placeOrder();
    chain.invoices.set(orderKeyOf(order.orderCode), {
      pdfHash: 'f'.repeat(64),
      totalAmount: 1,
      issuedAt: new Date(),
      revokedAt: null,
      revokeReason: null,
    });
    await completeOrder(order.orderId);
    const { invoice } = await blockchainOf(order.orderId);
    expect(invoice.status).toBe('PENDING');
    expect(invoice.lastError).toContain('1464');
    expect(chain.invoices.get(orderKeyOf(order.orderCode)).pdfHash).toBe('f'.repeat(64));
  });

  it('Khách hàng không xem / thao tác được blockchain của đơn trong trang quản trị', async () => {
    const order = await placeOrder();
    await request(app).get(`/orders/admin/${order.orderId}/blockchain`).set(auth(userToken)).expect(403);
    await request(app).post(`/orders/admin/${order.orderId}/blockchain/issue`).set(auth(userToken)).expect(403);
    await request(app).get(`/orders/admin/${order.orderId}/blockchain`).expect(401);
    expect((await request(app).get(`/orders/admin/${crypto.randomUUID()}/blockchain`).set(auth(staffToken)).expect(404)).body.code).toBe(1015);
  });
});
