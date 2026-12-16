import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { closeDatabase, pool } from '../../src/config/database.js';
import { lowStockBooks } from '../../src/modules/dashboard/dashboard.repository.js';
import { cleanupTestBooks, cleanupTestUsers, grantRole, TEST_BOOK_PREFIX, uniqueEmail } from '../helpers/test-utils.js';

/** Integration test Giai đoạn 3B: Cài đặt cửa hàng + Dashboard. Cài đặt gốc được khôi phục sau khi chạy. */
describe('Settings + Dashboard (integration)', () => {
  const app = createApp();
  const password = 'Secret123';
  const auth = (token) => ({ Authorization: `Bearer ${token}` });
  let adminToken = '';
  let staffToken = '';
  let userToken = '';
  let originalSettings;

  async function login(email, role) {
    await request(app).post('/auth/register').send({ email, password }).expect(200);
    if (role) await grantRole(email, role);
    return (await request(app).post('/auth/token').send({ email, password }).expect(200)).body.result.token;
  }

  const saveSettings = (token, body) => request(app).put('/settings').set(auth(token)).send(body);

  beforeAll(async () => {
    adminToken = await login(uniqueEmail('settings_admin'), 'ADMIN');
    staffToken = await login(uniqueEmail('settings_staff'), 'STAFF');
    userToken = await login(uniqueEmail('settings_user'));
    originalSettings = (await request(app).get('/settings').set(auth(adminToken)).expect(200)).body.result;
  });

  afterAll(async () => {
    await saveSettings(adminToken, originalSettings).expect(200); // trả lại cài đặt như cũ
    await cleanupTestUsers();
    await cleanupTestBooks();
    await closeDatabase();
  });

  it('Cài đặt: chỉ ADMIN (SETTINGS_MANAGE); STAFF và USER bị chặn; thông tin công khai ai cũng xem được', async () => {
    await request(app).get('/settings').expect(401);
    expect((await request(app).get('/settings').set(auth(staffToken)).expect(403)).body.code).toBe(1007);
    await saveSettings(userToken, originalSettings).expect(403);

    const pub = (await request(app).get('/settings/public').expect(200)).body.result;
    expect(Object.keys(pub).sort()).toEqual(['officeAddress', 'storeName', 'supportPhone']);
  });

  it('Cập nhật cài đặt: kiểm tra dữ liệu, lưu đúng kiểu bật/tắt', async () => {
    expect((await saveSettings(adminToken, { ...originalSettings, supportPhone: 'abc' }).expect(400)).body.message).toBe(
      'Invalid Vietnamese phone number',
    );
    const saved = (
      await saveSettings(adminToken, { ...originalSettings, storeName: 'N&P Test Store', stockAlert: true, newReview: false }).expect(200)
    ).body.result;
    expect(saved).toMatchObject({ storeName: 'N&P Test Store', stockAlert: true, newReview: false });
    expect((await request(app).get('/settings/public').expect(200)).body.result.storeName).toBe('N&P Test Store');
  });

  it('Dashboard: USER bị chặn; STAFF xem được; đủ số liệu, chuỗi doanh thu đúng số mốc', async () => {
    await request(app).get('/dashboard').set(auth(userToken)).expect(403);

    const week = (await request(app).get('/dashboard?range=7d').set(auth(staffToken)).expect(200)).body.result;
    expect(week.range).toBe('7d');
    expect(week.revenue.series).toHaveLength(7);
    expect(week.revenue.series[6]).toHaveProperty('label');
    expect(week.todos).toHaveProperty('pendingOrders');
    expect(week.todos.newReviews).toBeNull(); // đã tắt "đánh giá mới" ở test trước

    const year = (await request(app).get('/dashboard?range=12m').set(auth(staffToken)).expect(200)).body.result;
    expect(year.revenue.series).toHaveLength(12);
    expect((await request(app).get('/dashboard?range=abc').set(auth(staffToken)).expect(200)).body.result.range).toBe('30d');
  });

  it('Dashboard: đơn đã thanh toán hôm nay vào doanh thu; sách bán chạy và sắp hết hàng đúng', async () => {
    const before = (await request(app).get('/dashboard?range=7d').set(auth(adminToken)).expect(200)).body.result;

    const book = (
      await request(app).post('/books').set(auth(adminToken)).send({ title: `${TEST_BOOK_PREFIX} dashboard`, price: 1000000, stock: 30 }).expect(200)
    ).body.result;
    await request(app).post('/cart').set(auth(userToken)).send({ bookId: book.id, quantity: 25 }).expect(200);
    const { orderId } = (await request(app).post('/orders').set(auth(userToken)).send({ phone: '0912345678', address: 'HN' }).expect(200)).body.result;
    for (const status of ['CONFIRMED', 'SHIPPING', 'COMPLETED']) {
      await request(app).patch(`/orders/admin/${orderId}/status`).set(auth(adminToken)).send({ status }).expect(200);
    }

    const after = (await request(app).get('/dashboard?range=7d').set(auth(adminToken)).expect(200)).body.result;
    expect(after.revenue.total - before.revenue.total).toBe(25000000);
    expect(after.revenue.series[6].revenue - before.revenue.series[6].revenue).toBe(25000000);
    expect(after.topBooks[0]).toMatchObject({ bookId: book.id, sold: 25 }); // 25 cuốn trong 7 ngày -> đứng đầu
    expect(after.lowStock.enabled).toBe(true);
    expect(after.lowStock.items.length).toBeLessThanOrEqual(8); // Dashboard chỉ hiện tối đa 8 cuốn
    expect(after.lowStock.items.every((b) => b.stock < 10)).toBe(true);
    // Sách test còn 5 cuốn (< 10) -> nằm trong danh sách sắp hết (kiểm tra đủ, không giới hạn 8)
    const allLow = await lowStockBooks(pool, { threshold: 10, limit: 10000 });
    expect(allLow.find((b) => b.id === book.id)?.stock).toBe(5);

    // Tắt cảnh báo hết hàng trong Cài đặt -> Dashboard không trả danh sách nữa
    await saveSettings(adminToken, { ...originalSettings, stockAlert: false }).expect(200);
    const off = (await request(app).get('/dashboard?range=7d').set(auth(adminToken)).expect(200)).body.result;
    expect(off.lowStock).toMatchObject({ enabled: false, items: [] });
  });
});
