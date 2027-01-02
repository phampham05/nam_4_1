import request from 'supertest';
import { grantRole, loginForToken, uniqueEmail } from '../helpers/test-utils.js';

/**
 * Tiện ích chung cho bộ test tấn công (Giai đoạn 6E).
 * Mọi tài khoản tạo ra đều có đuôi @it-test.local -> cleanupTestUsers() xóa sau khi chạy.
 */
export const PASSWORD = 'Secret123';
export const bearer = (token) => ({ Authorization: `Bearer ${token}` });

/** Đăng ký + (tùy chọn) gán vai trò + đăng nhập -> { email, token }. ADMIN tự đi qua bước cài 2FA. */
export async function createAccount(app, prefix, role) {
  const email = uniqueEmail(prefix);
  await request(app).post('/auth/register').send({ email, password: PASSWORD }).expect(200);
  if (role) await grantRole(email, role);
  return { email, token: await loginForToken(app, email, PASSWORD) };
}

/** Lấy cookie refresh (dạng "tên=giá trị") từ response đăng nhập / refresh */
export const refreshCookieOf = (res, name = 'np_refresh') =>
  [res.headers['set-cookie'] ?? []].flat().find((c) => c.startsWith(`${name}=`));
