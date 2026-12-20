import { api } from '../../lib/api.js';

/** API quản trị đánh giá (xem Swagger: nhóm "Reviews (Admin)") */
export const reviewsApi = {
  list: (query) => api.get('/reviews/admin', { query }),
  summary: () => api.get('/reviews/admin/summary'),
  get: (id) => api.get(`/reviews/admin/${id}`),
  setStatus: (id, status) => api.patch(`/reviews/admin/${id}/status`, { status }),
  /** reply rỗng = xóa câu trả lời của cửa hàng */
  reply: (id, reply) => api.put(`/reviews/admin/${id}/reply`, { reply }),
  /** AI (Ollama) soạn NHÁP câu trả lời, admin đọc và sửa trước khi gửi */
  suggestReply: (id) => api.post(`/ai/review-reply/${id}`),
};
