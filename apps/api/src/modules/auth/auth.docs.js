import { jsonBody, secured, stdResponses } from '../../docs/helpers.js';

const tags = ['Auth'];

export const authDocs = {
  '/auth/register': {
    post: {
      tags,
      summary: 'Đăng ký tài khoản (role USER)',
      requestBody: jsonBody(
        {
          email: { type: 'string', example: 'khach@example.com' },
          password: { type: 'string', example: 'Secret123' },
          fullName: { type: 'string', example: 'Nguyễn Văn A' },
          dob: { type: 'string', format: 'date', example: '2000-01-31' },
        },
        ['email', 'password'],
      ),
      responses: stdResponses({ 400: 'Dữ liệu không hợp lệ (1002, 1003, 1004, 1008)', 429: 'Gửi quá nhiều request' }),
    },
  },
  '/auth/token': {
    post: {
      tags,
      summary: 'Đăng nhập: trả access token, đặt refresh token vào cookie httpOnly',
      description:
        'Phiên KHÁCH HÀNG (cookie np_refresh). Web cửa hàng gửi thêm area = "shop" để chặn tài khoản nhân viên (1036). ' +
        'Bỏ trống area (Swagger) -> đăng nhập được mọi tài khoản như trước. ' +
        'Tài khoản đã bật 2FA / ADMIN: trả { authenticated: false, mfaRequired | mfaSetupRequired, mfaToken } -> làm tiếp ở /auth/2fa/*.',
      requestBody: jsonBody(
        {
          email: { type: 'string', example: 'a@gmail.com' },
          password: { type: 'string', example: '123456' },
          area: { type: 'string', enum: ['shop'], description: 'Không bắt buộc' },
        },
        ['email', 'password'],
      ),
      responses: stdResponses({ 401: 'Sai email hoặc mật khẩu (1006)', 403: 'Tài khoản bị khóa (1022) / nhân viên đăng nhập trang khách (1036)' }),
    },
  },
  '/auth/admin/token': {
    post: {
      tags,
      summary: 'Đăng nhập KHU QUẢN TRỊ (chỉ ADMIN / STAFF) - phiên riêng, cookie np_admin_refresh (path /auth/admin)',
      description: 'ADMIN luôn phải qua 2FA: chưa cài -> mfaSetupRequired (cài ở /auth/admin/2fa/setup + activate); đã cài -> mfaRequired (/auth/admin/2fa/verify).',
      requestBody: jsonBody(
        { email: { type: 'string', example: 'admin@admin.com' }, password: { type: 'string', example: '12345678' } },
        ['email', 'password'],
      ),
      responses: stdResponses({ 401: 'Sai email hoặc mật khẩu (1006)', 403: 'Tài khoản bị khóa (1022) / không phải nhân viên (1035)' }),
    },
  },
  '/auth/admin/refresh': {
    post: {
      tags,
      summary: 'Gia hạn phiên quản trị bằng cookie np_admin_refresh (xoay vòng; bị gỡ quyền nhân viên -> 1035)',
      responses: stdResponses({ 401: 'Refresh token không hợp lệ / đã dùng / hết hạn', 403: 'Không còn là nhân viên (1035)' }),
    },
  },
  '/auth/admin/logout': {
    post: {
      tags,
      summary: 'Đăng xuất khu quản trị (không ảnh hưởng phiên khách hàng trên cùng trình duyệt)',
      security: secured,
      responses: stdResponses(),
    },
  },
  '/auth/refresh': {
    post: {
      tags,
      summary: 'Cấp access token mới bằng refresh token trong cookie (xoay vòng token)',
      responses: stdResponses({ 401: 'Refresh token không hợp lệ / đã dùng / hết hạn' }),
    },
  },
  '/auth/introspect': {
    post: {
      tags,
      summary: 'Kiểm tra access token còn hiệu lực',
      requestBody: jsonBody({ token: { type: 'string' } }, ['token']),
      responses: stdResponses(),
    },
  },
  '/auth/logout': {
    post: {
      tags,
      summary: 'Đăng xuất: vô hiệu hóa access token và refresh token',
      security: secured,
      responses: stdResponses(),
    },
  },
  '/auth/change-password': {
    post: {
      tags,
      summary: 'Đổi mật khẩu (đăng xuất khỏi các thiết bị khác)',
      security: secured,
      requestBody: jsonBody(
        { currentPassword: { type: 'string' }, newPassword: { type: 'string' } },
        ['currentPassword', 'newPassword'],
      ),
      responses: stdResponses({ 400: 'Mật khẩu hiện tại sai (1023) / mật khẩu mới quá ngắn (1024)' }),
    },
  },
};
