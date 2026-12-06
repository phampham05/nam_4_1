import { api } from '../../lib/api.js';

/** API quản trị đơn hàng (xem Swagger: http://localhost:8080/api/docs, nhóm "Orders (Admin)") */
export const ordersApi = {
  list: (query) => api.get('/orders/admin', { query }),
  stats: () => api.get('/orders/admin/stats'),
  get: (id) => api.get(`/orders/admin/${id}`),
  updateStatus: (id, status) => api.patch(`/orders/admin/${id}/status`, { status }),
  confirmPayment: (id) => api.post(`/orders/admin/${id}/confirm-payment`),
  /** Tải file PDF hóa đơn (có gửi kèm token) -> { blob, fileName } */
  invoice: (id) => api.download(`/orders/admin/${id}/invoice`, { download: 1 }),
};
