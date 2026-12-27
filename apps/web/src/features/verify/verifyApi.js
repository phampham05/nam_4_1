import { api } from '../../lib/api.js';

/** API xác thực hóa đơn CÔNG KHAI (không cần đăng nhập) - Swagger nhóm "Invoices" */
export const verifyApi = {
  /** Tra cứu theo mã đơn: dữ liệu đọc trực tiếp từ blockchain */
  lookup: (orderCode) => api.get(`/invoices/verify/${encodeURIComponent(orderCode)}`),
  /** Đối chiếu mã băm SHA-256 của file PDF (file không gửi lên server) */
  verifyHash: ({ orderCode, pdfSha256 }) => api.post('/invoices/verify', { orderCode: orderCode || undefined, pdfSha256 }),
};
