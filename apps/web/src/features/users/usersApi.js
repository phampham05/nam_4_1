import { api } from '../../lib/api.js';

/** API quản lý tài khoản (xem Swagger: nhóm "Users"), quyền USER_MANAGE */
export const usersApi = {
  list: () => api.get('/users'),
  roles: () => api.get('/roles'),
  create: (body) => api.post('/users', body),
  update: (id, body) => api.put(`/users/${id}`, body),
  setStatus: (id, status) => api.patch(`/users/${id}/status`, { status }),
  remove: (id) => api.delete(`/users/${id}`),
};
