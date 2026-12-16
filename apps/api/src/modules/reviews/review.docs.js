import { jsonBody, pathParam, secured, stdResponses } from '../../docs/helpers.js';

const tags = ['Reviews'];
const adminTags = ['Reviews (Admin)'];
const bookId = pathParam('bookId', 'ID sách (UUID)');
const reviewId = pathParam('reviewId', 'ID đánh giá (UUID)');
const auth = { 401: 'Chưa đăng nhập (1006)' };
const manage = { ...auth, 403: 'Không có quyền REVIEW_MANAGE (1007)' };
const query = (name, description, schema = { type: 'string' }) => ({ name, in: 'query', required: false, description, schema });
const reviewBody = jsonBody(
  { rating: { type: 'integer', minimum: 1, maximum: 5, example: 5 }, content: { type: 'string', example: 'Sách hay, giao nhanh' } },
  ['rating', 'content'],
);

export const reviewDocs = {
  '/books/{bookId}/reviews': {
    get: {
      tags,
      summary: 'Đánh giá đang hiện của 1 sách + điểm trung bình, số lượng theo từng mức sao',
      parameters: [bookId],
      responses: stdResponses({ 404: 'Không có sách (1012)' }),
    },
    post: {
      tags,
      summary: 'Viết đánh giá (chỉ người đã nhận hàng, mỗi người 1 lần / sách)',
      security: secured,
      parameters: [bookId],
      requestBody: reviewBody,
      responses: stdResponses({ ...auth, 400: 'Đã đánh giá rồi (1033) / dữ liệu sai', 403: 'Chưa mua hoặc chưa nhận sách (1453)' }),
    },
  },
  '/books/{bookId}/reviews/me': {
    get: {
      tags,
      summary: 'Đánh giá của tôi với sách này: đã viết chưa, có được viết không (reason: NOT_PURCHASED | ALREADY_REVIEWED)',
      security: secured,
      parameters: [bookId],
      responses: stdResponses(auth),
    },
  },
  '/books/{bookId}/reviews/{reviewId}': {
    put: {
      tags,
      summary: 'Sửa đánh giá của tôi (điểm sao sách tự tính lại)',
      security: secured,
      parameters: [bookId, reviewId],
      requestBody: reviewBody,
      responses: stdResponses({ ...auth, 403: 'Không phải đánh giá của bạn (1034)', 404: 'Không có (1031)' }),
    },
    delete: {
      tags,
      summary: 'Xóa đánh giá của tôi',
      security: secured,
      parameters: [bookId, reviewId],
      responses: stdResponses({ ...auth, 403: 'Không phải đánh giá của bạn (1034)', 404: 'Không có (1031)' }),
    },
  },
  '/reviews/admin': {
    get: {
      tags: adminTags,
      summary: 'Danh sách đánh giá (lọc + phân trang)',
      security: secured,
      parameters: [
        query('q', 'Tìm theo tên sách, email, tên khách, nội dung'),
        query('status', 'APPROVED (đang hiện) | REJECTED (đã ẩn) | PENDING (dữ liệu cũ)'),
        query('rating', 'Số sao 1-5', { type: 'integer' }),
        query('page', 'Trang, bắt đầu từ 0', { type: 'integer', default: 0 }),
        query('size', 'Số dòng mỗi trang (1-100)', { type: 'integer', default: 10 }),
      ],
      responses: stdResponses(manage),
    },
  },
  '/reviews/admin/summary': {
    get: { tags: adminTags, summary: 'Số liệu: tổng, đang hiện, đã ẩn, mới 7 ngày, chưa trả lời, điểm trung bình', security: secured, responses: stdResponses(manage) },
  },
  '/reviews/admin/{reviewId}': {
    get: { tags: adminTags, summary: 'Chi tiết đánh giá (kèm thảo luận cũ của bản Java)', security: secured, parameters: [reviewId], responses: stdResponses({ ...manage, 404: 'Không có (1031)' }) },
  },
  '/reviews/admin/{reviewId}/status': {
    patch: {
      tags: adminTags,
      summary: 'Ẩn (REJECTED) / hiện lại (APPROVED) đánh giá',
      security: secured,
      parameters: [reviewId],
      requestBody: jsonBody({ status: { type: 'string', enum: ['APPROVED', 'REJECTED'] } }, ['status']),
      responses: stdResponses({ ...manage, 400: 'Sai trạng thái (1032)', 404: 'Không có (1031)' }),
    },
  },
  '/reviews/admin/{reviewId}/reply': {
    put: {
      tags: adminTags,
      summary: 'Phản hồi của cửa hàng (gửi chuỗi rỗng để xóa phản hồi)',
      security: secured,
      parameters: [reviewId],
      requestBody: jsonBody({ reply: { type: 'string', example: 'Cảm ơn bạn đã ủng hộ cửa hàng!' } }, ['reply']),
      responses: stdResponses({ ...manage, 404: 'Không có (1031)' }),
    },
  },
};
