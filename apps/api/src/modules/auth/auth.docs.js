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
      requestBody: jsonBody(
        { email: { type: 'string', example: 'a@gmail.com' }, password: { type: 'string', example: '123456' } },
        ['email', 'password'],
      ),
      responses: stdResponses({ 401: 'Sai email hoặc mật khẩu (1006)', 403: 'Tài khoản bị khóa (1022)' }),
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
