import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { closeDatabase } from '../../src/config/database.js';
import { cleanupTestUsers, getRefreshCookie, getSetCookieHeader, grantRole, uniqueEmail } from '../helpers/test-utils.js';

/**
 * Giai đoạn 7A: 2 khu đăng nhập trên cùng 1 web, 2 phiên tách riêng.
 * - Khách:    /auth/token (area=shop)  -> cookie np_refresh       (path /auth)
 * - Quản trị: /auth/admin/token        -> cookie np_admin_refresh (path /auth/admin)
 * - Nhân viên không mua hàng được (thêm giỏ / đặt đơn).
 */
describe('Tách đăng nhập khách hàng / quản trị (integration)', () => {
  const app = createApp();
  const password = 'Secret123';
  const customer = uniqueEmail('area_customer');
  const staff = uniqueEmail('area_staff');

  beforeAll(async () => {
    await request(app).post('/auth/register').send({ email: customer, password }).expect(200);
    await request(app).post('/auth/register').send({ email: staff, password }).expect(200);
    await grantRole(staff, 'STAFF');
  });

  afterAll(async () => {
    await cleanupTestUsers();
    await closeDatabase();
  });

  it('Trang quản trị: nhân viên đăng nhập được, cookie riêng np_admin_refresh (path /auth/admin)', async () => {
    const res = await request(app).post('/auth/admin/token').send({ email: staff, password }).expect(200);
    expect(res.body.result.token).toBeTruthy();
    const header = getSetCookieHeader(res);
    expect(header).toContain('np_admin_refresh=');
    expect(header).toMatch(/Path=\/auth\/admin/);
    expect(header).toMatch(/HttpOnly/);
    expect(header).not.toContain('np_refresh=');
  });

  it('Trang quản trị: tài khoản khách bị từ chối (1035); sai mật khẩu vẫn chỉ báo 1006 (không lộ thông tin)', async () => {
    expect((await request(app).post('/auth/admin/token').send({ email: customer, password }).expect(403)).body.code).toBe(1035);
    expect((await request(app).post('/auth/admin/token').send({ email: customer, password: 'Sai12345' }).expect(401)).body.code).toBe(1006);
  });

  it('Trang khách (area=shop): nhân viên bị yêu cầu dùng trang quản trị (1036); khách đăng nhập bình thường', async () => {
    expect((await request(app).post('/auth/token').send({ email: staff, password, area: 'shop' }).expect(403)).body.code).toBe(1036);
    const res = await request(app).post('/auth/token').send({ email: customer, password, area: 'shop' }).expect(200);
    expect(getSetCookieHeader(res)).toContain('np_refresh=');
  });

  it('2 phiên độc lập: refresh / đăng xuất bên quản trị không đụng phiên khách', async () => {
    const adminLogin = await request(app).post('/auth/admin/token').send({ email: staff, password }).expect(200);
    const adminCookie = getRefreshCookie(adminLogin, 'np_admin_refresh');
    const shopLogin = await request(app).post('/auth/token').send({ email: customer, password, area: 'shop' }).expect(200);
    const shopCookie = getRefreshCookie(shopLogin);

    // Cookie quản trị không dùng được ở /auth/refresh (khách) và ngược lại
    await request(app).post('/auth/refresh').set('Cookie', adminCookie).expect(401);
    await request(app).post('/auth/admin/refresh').set('Cookie', shopCookie).expect(401);

    const renewed = await request(app).post('/auth/admin/refresh').set('Cookie', adminCookie).expect(200);
    const newAdminCookie = getRefreshCookie(renewed, 'np_admin_refresh');
    await request(app).post('/auth/admin/logout').set('Cookie', newAdminCookie).expect(200);
    await request(app).post('/auth/admin/refresh').set('Cookie', newAdminCookie).expect(401);

    // Phiên khách vẫn còn
    await request(app).post('/auth/refresh').set('Cookie', shopCookie).expect(200);
  });

  it('Nhân viên không thêm giỏ / đặt hàng được (1037)', async () => {
    const token = (await request(app).post('/auth/admin/token').send({ email: staff, password }).expect(200)).body.result.token;
    const book = (await request(app).get('/books').query({ size: 1 }).expect(200)).body.result?.content?.[0];
    const cart = await request(app).post('/cart').set('Authorization', `Bearer ${token}`).send({ bookId: book?.id ?? '00000000-0000-0000-0000-000000000000', quantity: 1 }).expect(403);
    expect(cart.body.code).toBe(1037);
    const order = await request(app).post('/orders').set('Authorization', `Bearer ${token}`).send({ phone: '0912345678', address: 'Hà Nội' }).expect(403);
    expect(order.body.code).toBe(1037);
  });
});
