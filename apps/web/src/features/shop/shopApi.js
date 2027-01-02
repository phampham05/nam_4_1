import { api } from '../../lib/api.js';

/**
 * API cho giao diện KHÁCH HÀNG (Giai đoạn 7A). Toàn bộ đã có sẵn ở backend:
 * sách + đánh giá (công khai), giỏ hàng / đơn hàng / hồ sơ (phải đăng nhập, chỉ dữ liệu của chính mình).
 */
export const shopApi = {
  // Sách (công khai)
  books: (query) => api.get('/books', { query }),
  categories: () => api.get('/books/categories'),
  book: (id) => api.get(`/books/${id}`),
  publicSettings: () => api.get('/settings/public'),

  // Đánh giá
  reviews: (bookId) => api.get(`/books/${bookId}/reviews`),
  myReviewStatus: (bookId) => api.get(`/books/${bookId}/reviews/me`),
  createReview: (bookId, body) => api.post(`/books/${bookId}/reviews`, body),
  updateReview: (bookId, reviewId, body) => api.put(`/books/${bookId}/reviews/${reviewId}`, body),
  deleteReview: (bookId, reviewId) => api.delete(`/books/${bookId}/reviews/${reviewId}`),

  // Giỏ hàng
  cart: () => api.get('/cart'),
  addToCart: (bookId, quantity) => api.post('/cart', { bookId, quantity }),
  updateCartItem: (itemId, quantity) => api.put(`/cart/${itemId}`, { quantity }),
  removeCartItem: (itemId) => api.delete(`/cart/${itemId}`),
  clearCart: () => api.delete('/cart/clear'),

  // Đơn hàng của tôi
  placeOrder: (body) => api.post('/orders', body),
  myOrders: () => api.get('/orders'),
  myOrder: (id) => api.get(`/orders/${id}`),
  paymentSession: (id) => api.get(`/orders/${id}/payment-session`),
  cancelOrder: (id) => api.post(`/orders/${id}/cancel`),
  // 7D: thanh toán ETH qua MetaMask
  cryptoQuote: (id, payer) => api.post(`/orders/${id}/crypto/quote`, { payer }),
  cryptoConfirm: (id) => api.post(`/orders/${id}/crypto/confirm`),
  invoice: (id) => api.download(`/orders/${id}/invoice`, { download: 1 }),

  // Tài khoản
  register: (body) => api.post('/auth/register', body),
  updateMe: (body) => api.put('/users/me', body),
  changePassword: (body) => api.post('/auth/change-password', body),
};
