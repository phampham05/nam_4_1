import { api } from '../../lib/api.js';

/** Xác thực 2 lớp của CHÍNH tài khoản đang đăng nhập (Giai đoạn 6B). Dùng chung cho khu khách và khu quản trị. */
export const mfaApi = {
  status: () => api.get('/users/my-2fa'),
  setup: () => api.post('/users/my-2fa/setup'),
  enable: (code) => api.post('/users/my-2fa/enable', { code }),
  disable: (body) => api.post('/users/my-2fa/disable', body),
  regenerateCodes: (code) => api.post('/users/my-2fa/recovery-codes', { code }),
};
