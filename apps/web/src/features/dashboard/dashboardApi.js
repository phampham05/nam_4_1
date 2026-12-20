import { api } from '../../lib/api.js';

/** API Dashboard (xem Swagger: nhóm "Dashboard") */
export const dashboardApi = {
  get: (range) => api.get('/dashboard', { query: { range } }),
};
