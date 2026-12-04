import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { closeDatabase } from '../../src/config/database.js';
import { cleanupTestUsers, grantRole, uniqueEmail } from '../helpers/test-utils.js';

/**
 * Integration test: phân quyền RBAC (ADMIN / STAFF / USER) và ABAC (quyền sở hữu).
 * Yêu cầu đã chạy `npm run db:migrate` (có role STAFF và các permission).
 */
describe('Users + RBAC/ABAC (integration)', () => {
  const app = createApp();
  const password = 'Secret123';
  const adminEmail = uniqueEmail('admin');
  const staffEmail = uniqueEmail('staff');
  const userEmail = uniqueEmail('user');
  const tokens = { admin: '', staff: '', user: '' };
  let adminId = '';

  const bearer = (token) => ({ Authorization: `Bearer ${token}` });

  async function registerAndLogin(email, role) {
    const reg = await request(app).post('/auth/register').send({ email, password }).expect(200);
    if (role) await grantRole(email, role);
    const login = await request(app).post('/auth/token').send({ email, password }).expect(200);
    return { id: reg.body.result.id, token: login.body.result.token };
  }

  beforeAll(async () => {
    const admin = await registerAndLogin(adminEmail, 'ADMIN');
    adminId = admin.id;
    tokens.admin = admin.token;
    tokens.staff = (await registerAndLogin(staffEmail, 'STAFF')).token;
    tokens.user = (await registerAndLogin(userEmail)).token;
  });

  afterAll(async () => {
    await cleanupTestUsers();
    await closeDatabase();
  });

  it('USER xem danh sách người dùng -> 403 (1007)', async () => {
    const res = await request(app).get('/users').set(bearer(tokens.user)).expect(403);
    expect(res.body.code).toBe(1007);
  });

  it('STAFF không có quyền USER_MANAGE -> 403', async () => {
    await request(app).get('/users').set(bearer(tokens.staff)).expect(403);
  });

  it('ADMIN xem danh sách -> 200, có dữ liệu cũ, không lộ mật khẩu', async () => {
    const res = await request(app).get('/users').set(bearer(tokens.admin)).expect(200);
    expect(res.body.result.length).toBeGreaterThanOrEqual(18);
    expect(JSON.stringify(res.body)).not.toMatch(/"password"|\$2a\$/);
  });

  it('ADMIN xem danh sách role: có STAFF với đúng quyền', async () => {
    const res = await request(app).get('/roles').set(bearer(tokens.admin)).expect(200);
    const staff = res.body.result.find((r) => r.name === 'STAFF');
    const perms = staff.permissions.map((p) => p.name);
    expect(perms).toEqual(expect.arrayContaining(['BOOK_MANAGE', 'ORDER_MANAGE']));
    expect(perms).not.toContain('USER_MANAGE');
  });

  it('USER tự tạo permission -> 403 (lỗi phân quyền của bản Java đã được sửa)', async () => {
    await request(app).post('/permissions').set(bearer(tokens.user)).send({ name: 'HACK' }).expect(403);
  });

  it('Không thể xóa role hệ thống', async () => {
    const res = await request(app).delete('/roles/USER').set(bearer(tokens.admin)).expect(403);
    expect(res.body.code).toBe(1007);
  });

  it('PUT /users/me: gửi kèm status/roles/email -> chỉ cập nhật field hợp lệ', async () => {
    const res = await request(app)
      .put('/users/me')
      .set(bearer(tokens.user))
      .send({ fullName: 'Tên Mới', phone: '0912345678', roles: ['ADMIN'], status: 'DISABLED', email: 'x@x.vn' })
      .expect(200);
    expect(res.body.result.fullName).toBe('Tên Mới');
    expect(res.body.result.phone).toBe('0912345678');
    expect(res.body.result.email).toBe(userEmail);
    expect(res.body.result.roles.map((r) => r.name)).toEqual(['USER']);
    expect(res.body.result.status).toBe('ACTIVE');
  });

  it('ADMIN tạo / sửa / khóa / xóa tài khoản', async () => {
    const newEmail = uniqueEmail('created');
    const created = await request(app)
      .post('/users')
      .set(bearer(tokens.admin))
      .send({ email: newEmail, password, fullName: 'Nhân Viên Mới', roles: ['STAFF'] })
      .expect(200);
    const id = created.body.result.id;
    expect(created.body.result.roles.map((r) => r.name)).toEqual(['STAFF']);

    const updated = await request(app)
      .put(`/users/${id}`)
      .set(bearer(tokens.admin))
      .send({ fullName: 'Đã Sửa', roles: ['USER'] })
      .expect(200);
    expect(updated.body.result.fullName).toBe('Đã Sửa');
    expect(updated.body.result.roles.map((r) => r.name)).toEqual(['USER']);

    const badStatus = await request(app)
      .patch(`/users/${id}/status`)
      .set(bearer(tokens.admin))
      .send({ status: 'abc' })
      .expect(400);
    expect(badStatus.body.code).toBe(1025);

    // Khóa tài khoản -> không đăng nhập được nữa (1022)
    await request(app).patch(`/users/${id}/status`).set(bearer(tokens.admin)).send({ status: 'DISABLED' }).expect(200);
    const blocked = await request(app).post('/auth/token').send({ email: newEmail, password }).expect(403);
    expect(blocked.body.code).toBe(1022);

    await request(app).delete(`/users/${id}`).set(bearer(tokens.admin)).expect(200);
    const gone = await request(app).get(`/users/${id}`).set(bearer(tokens.admin)).expect(404);
    expect(gone.body.code).toBe(1005);
  });

  it('Tài khoản bị khóa: token đang dùng cũng bị chặn ngay (1022)', async () => {
    const email = uniqueEmail('lock');
    const reg = await request(app).post('/auth/register').send({ email, password }).expect(200);
    const login = await request(app).post('/auth/token').send({ email, password }).expect(200);

    await request(app)
      .patch(`/users/${reg.body.result.id}/status`)
      .set(bearer(tokens.admin))
      .send({ status: 'DISABLED' })
      .expect(200);

    const res = await request(app)
      .get('/users/my-info')
      .set(bearer(login.body.result.token))
      .expect(403);
    expect(res.body.code).toBe(1022);
  });

  it('ABAC: ADMIN không thể tự khóa, tự xóa, tự gỡ quyền ADMIN của mình', async () => {
    await request(app).patch(`/users/${adminId}/status`).set(bearer(tokens.admin)).send({ status: 'DISABLED' }).expect(403);
    await request(app).delete(`/users/${adminId}`).set(bearer(tokens.admin)).expect(403);
    await request(app).put(`/users/${adminId}`).set(bearer(tokens.admin)).send({ roles: ['USER'] }).expect(403);
  });
});
