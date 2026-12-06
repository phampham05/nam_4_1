import { jsonBody, pathParam, secured, stdResponses } from '../../docs/helpers.js';

const tags = ['Cart'];
const id = pathParam('id', 'ID dòng trong giỏ hàng (UUID)');
const auth = { 401: 'Chưa đăng nhập (1006)' };

export const cartDocs = {
  '/cart': {
    get: { tags, summary: 'Xem giỏ hàng của tôi', security: secured, responses: stdResponses(auth) },
    post: {
      tags,
      summary: 'Thêm sách vào giỏ (đã có thì cộng dồn số lượng)',
      security: secured,
      requestBody: jsonBody(
        { bookId: { type: 'string', example: 'uuid của sách' }, quantity: { type: 'integer', example: 1 } },
        ['bookId'],
      ),
      responses: stdResponses({ ...auth, 400: 'Vượt tồn kho (1011) / số lượng sai (1019)', 404: 'Không có sách (1012)' }),
    },
  },
  '/cart/clear': {
    delete: { tags, summary: 'Xóa hết giỏ hàng', security: secured, responses: stdResponses(auth) },
  },
  '/cart/{id}': {
    put: {
      tags,
      summary: 'Đổi số lượng 1 dòng trong giỏ',
      security: secured,
      parameters: [id],
      requestBody: jsonBody({ quantity: { type: 'integer', example: 2 } }, ['quantity']),
      responses: stdResponses({ ...auth, 400: 'Vượt tồn kho (1011)', 404: 'Không có dòng này trong giỏ CỦA BẠN (1014)' }),
    },
    delete: { tags, summary: 'Bỏ 1 sách khỏi giỏ', security: secured, parameters: [id], responses: stdResponses({ ...auth, 404: 'Không có (1014)' }) },
  },
};
