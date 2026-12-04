import { api } from '../../lib/api.js';

/** Các hàm gọi API module Sách (xem Swagger: http://localhost:8080/api/docs) */
export const booksApi = {
  list: (query) => api.get('/books', { query }),
  categories: () => api.get('/books/categories'),
  stats: () => api.get('/books/stats'),
  get: (id) => api.get(`/books/${id}`),
  create: (book) => api.post('/books', book),
  update: (id, book) => api.put(`/books/${id}`, book),
  remove: (id) => api.delete(`/books/${id}`),
  bulkDelete: (ids) => api.post('/books/bulk-delete', { ids }),
  copy: (id) => api.post(`/books/${id}/copy`),
  bulkCopy: (ids) => api.post('/books/bulk-copy', { ids }),
  trash: (query) => api.get('/books/trash', { query }),
  restore: (id) => api.post(`/books/${id}/restore`),
  bulkRestore: (ids) => api.post('/books/bulk-restore', { ids }),
  exportFile: (query) => api.download('/books/export', query),
  importPreview: (file) => api.post('/books/import/preview', toFormData(file)),
  importCommit: (file) => api.post('/books/import', toFormData(file)),
  uploadImage: (file) => api.post('/books/upload-image', toFormData(file)),
};

function toFormData(file) {
  const form = new FormData();
  form.append('file', file);
  return form;
}
