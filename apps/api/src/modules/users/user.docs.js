import { jsonBody, pathParam, secured, stdResponses } from '../../docs/helpers.js';

const tags = ['Users'];
const userId = pathParam('userId', 'ID người dùng');
const adminOnly = { 401: 'Chưa đăng nhập (1006)', 403: 'Không có quyền USER_MANAGE (1007)' };

export const userDocs = {
  '/users/my-info': {
    get: { tags, summary: 'Thông tin tài khoản đang đăng nhập', security: secured, responses: stdResponses() },
  },
  '/users/me': {
    put: {
      tags,
      summary: 'Tự cập nhật hồ sơ của mình',
      security: secured,
      requestBody: jsonBody({
        fullName: { type: 'string' },
        phone: { type: 'string', example: '0912345678' },
        address: { type: 'string' },
        bio: { type: 'string' },
        twoFactorEnabled: { type: 'boolean' },
      }),
      responses: stdResponses(),
    },
  },
  '/users': {
    get: { tags, summary: 'Danh sách người dùng', security: secured, responses: stdResponses(adminOnly) },
    post: {
      tags,
      summary: 'Admin tạo tài khoản',
      security: secured,
      requestBody: jsonBody(
        {
          email: { type: 'string' },
          password: { type: 'string' },
          fullName: { type: 'string' },
          roles: { type: 'array', items: { type: 'string' }, example: ['STAFF'] },
        },
        ['email', 'password'],
      ),
      responses: stdResponses(adminOnly),
    },
  },
  '/users/{userId}': {
    get: { tags, summary: 'Chi tiết người dùng', security: secured, parameters: [userId], responses: stdResponses(adminOnly) },
    put: {
      tags,
      summary: 'Admin sửa họ tên / vai trò',
      security: secured,
      parameters: [userId],
      requestBody: jsonBody({ fullName: { type: 'string' }, roles: { type: 'array', items: { type: 'string' } } }),
      responses: stdResponses(adminOnly),
    },
    delete: { tags, summary: 'Admin xóa người dùng', security: secured, parameters: [userId], responses: stdResponses(adminOnly) },
  },
  '/users/{userId}/status': {
    patch: {
      tags,
      summary: 'Admin khóa / mở khóa tài khoản',
      security: secured,
      parameters: [userId],
      requestBody: jsonBody({ status: { type: 'string', example: 'DISABLED' } }, ['status']),
      responses: stdResponses(adminOnly),
    },
  },
};
