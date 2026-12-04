import { jsonBody, pathParam, secured, stdResponses } from '../../docs/helpers.js';

const forbidden = { 403: 'Không có quyền ROLE_MANAGE (1007)' };

export const roleDocs = {
  '/roles': {
    get: { tags: ['Roles'], summary: 'Danh sách vai trò kèm quyền', security: secured, responses: stdResponses(forbidden) },
    post: {
      tags: ['Roles'],
      summary: 'Tạo / cập nhật vai trò',
      security: secured,
      requestBody: jsonBody(
        {
          name: { type: 'string', example: 'EDITOR' },
          description: { type: 'string' },
          permissions: { type: 'array', items: { type: 'string' }, example: ['BOOK_MANAGE'] },
        },
        ['name'],
      ),
      responses: stdResponses(forbidden),
    },
  },
  '/roles/{role}': {
    delete: {
      tags: ['Roles'],
      summary: 'Xóa vai trò (không xóa được ADMIN, STAFF, USER)',
      security: secured,
      parameters: [pathParam('role', 'Tên vai trò')],
      responses: stdResponses(forbidden),
    },
  },
  '/permissions': {
    get: { tags: ['Permissions'], summary: 'Danh sách quyền', security: secured, responses: stdResponses(forbidden) },
    post: {
      tags: ['Permissions'],
      summary: 'Tạo / cập nhật quyền',
      security: secured,
      requestBody: jsonBody({ name: { type: 'string' }, description: { type: 'string' } }, ['name']),
      responses: stdResponses(forbidden),
    },
  },
  '/permissions/{permission}': {
    delete: {
      tags: ['Permissions'],
      summary: 'Xóa quyền (không xóa được quyền hệ thống)',
      security: secured,
      parameters: [pathParam('permission', 'Tên quyền')],
      responses: stdResponses(forbidden),
    },
  },
};
