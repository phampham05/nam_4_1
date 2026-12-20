import { AppError } from '../../common/errors/app-error.js';
import { mysqlErrorCode, pool, withTransaction } from '../../config/database.js';
import { findBookById } from '../books/book.repository.js';
import * as reviewRepo from './review.repository.js';

// ===================== Chuyển dữ liệu DB -> API =====================

const bitToBool = (value) => (Buffer.isBuffer(value) ? value[0] === 1 : Boolean(value));

/** Ẩn bớt email khi hiển thị công khai: "nguyenvana@gmail.com" -> "ng***@gmail.com" */
export function maskEmail(email) {
  if (!email || !email.includes('@')) return 'Khách hàng';
  const [name, domain] = email.split('@');
  return `${name.slice(0, 2)}***@${domain}`;
}

/** Dữ liệu công khai (trang chi tiết sách): KHÔNG có email đầy đủ, user id */
export function toPublicReview(row, currentUserId) {
  return {
    id: row.id,
    rating: row.rating,
    content: row.content,
    reviewerName: row.user_name?.trim() || maskEmail(row.user_email),
    verifiedPurchase: bitToBool(row.verified_purchase),
    adminReply: row.admin_reply,
    repliedAt: row.replied_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    mine: currentUserId !== undefined && row.user_id === currentUserId,
  };
}

/** Dữ liệu cho admin: đủ thông tin người viết + sách */
export function toAdminReview(row, legacyReplies = []) {
  return {
    id: row.id,
    bookId: row.book_id,
    bookTitle: row.book_title,
    bookImage: row.book_image,
    userId: row.user_id,
    userEmail: row.user_email,
    userName: row.user_name,
    rating: row.rating,
    content: row.content,
    status: row.status,
    verifiedPurchase: bitToBool(row.verified_purchase),
    adminReply: row.admin_reply,
    repliedAt: row.replied_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    // Dữ liệu thảo luận của bản Java: chỉ hiển thị
    customerReply: row.customer_reply,
    legacyReplies: legacyReplies.map((r) => ({
      id: r.id,
      content: r.content,
      author: r.user_name?.trim() || r.user_email,
      createdAt: r.created_at,
    })),
  };
}

async function ensureBookExists(db, bookId) {
  const book = await findBookById(db, bookId);
  if (!book) throw new AppError('BOOK_NOT_FOUND');
  return book;
}

/** Đánh giá phải thuộc đúng sách trên URL và (nếu truyền userId) đúng chủ sở hữu */
async function loadOwnReview(db, bookId, reviewId, userId) {
  const review = await reviewRepo.findReviewById(db, reviewId, { forUpdate: true });
  if (!review || review.book_id !== bookId) throw new AppError('REVIEW_NOT_FOUND');
  if (review.user_id !== userId) throw new AppError('REVIEW_PERMISSION_DENIED');
  return review;
}

// ===================== Công khai =====================

export async function getBookReviews(bookId) {
  await ensureBookExists(pool, bookId);
  const [rows, summary] = await Promise.all([
    reviewRepo.listApprovedByBook(pool, bookId),
    reviewRepo.getBookRatingSummary(pool, bookId),
  ]);
  return { summary, reviews: rows.map((row) => toPublicReview(row)) };
}

// ===================== Khách hàng (đã đăng nhập) =====================

/** Trạng thái đánh giá của tôi với 1 cuốn sách: đã viết chưa / có được viết không */
export async function getMyReviewStatus(userId, bookId) {
  await ensureBookExists(pool, bookId);
  const existing = await reviewRepo.findUserReviewForBook(pool, userId, bookId);
  if (existing) return { canReview: false, reason: 'ALREADY_REVIEWED', review: { ...toPublicReview(existing, userId), status: existing.status } };
  const purchased = await reviewRepo.hasCompletedPurchase(pool, userId, bookId);
  return { canReview: purchased, reason: purchased ? null : 'NOT_PURCHASED', review: null };
}

/** Chỉ người ĐÃ NHẬN HÀNG (đơn hoàn thành) mới được đánh giá, mỗi người 1 lần / sách */
export async function createReview(userId, bookId, { rating, content }) {
  let reviewId;
  try {
    await withTransaction(async (conn) => {
      await ensureBookExists(conn, bookId);
      if (await reviewRepo.findUserReviewForBook(conn, userId, bookId)) throw new AppError('REVIEW_ALREADY_EXISTS');
      if (!(await reviewRepo.hasCompletedPurchase(conn, userId, bookId))) throw new AppError('REVIEW_PURCHASE_REQUIRED');
      reviewId = await reviewRepo.insertReview(conn, { userId, bookId, rating, content });
      await reviewRepo.recalculateBookRating(conn, bookId);
    });
  } catch (error) {
    // 2 yêu cầu gửi cùng lúc -> chỉ mục duy nhất uk_review_book_user chặn bản thứ 2
    if (mysqlErrorCode(error) === 'ER_DUP_ENTRY') throw new AppError('REVIEW_ALREADY_EXISTS');
    throw error;
  }
  return toPublicReview(await reviewRepo.findReviewById(pool, reviewId), userId);
}

export async function updateMyReview(userId, bookId, reviewId, { rating, content }) {
  await withTransaction(async (conn) => {
    await loadOwnReview(conn, bookId, reviewId, userId);
    await reviewRepo.updateReviewContent(conn, reviewId, { rating, content });
    await reviewRepo.recalculateBookRating(conn, bookId);
  });
  return toPublicReview(await reviewRepo.findReviewById(pool, reviewId), userId);
}

export async function deleteMyReview(userId, bookId, reviewId) {
  await withTransaction(async (conn) => {
    await loadOwnReview(conn, bookId, reviewId, userId);
    await reviewRepo.deleteReview(conn, reviewId);
    await reviewRepo.recalculateBookRating(conn, bookId);
  });
}

// ===================== Quản trị (REVIEW_MANAGE) =====================

export async function listReviews(query) {
  const { rows, total } = await reviewRepo.listReviewsAdmin(pool, query);
  return {
    content: rows.map((row) => toAdminReview(row)),
    page: query.page,
    size: query.size,
    totalElements: total,
    totalPages: Math.ceil(total / query.size),
  };
}

export const getSummary = () => reviewRepo.getAdminSummary(pool);

export async function getReview(reviewId) {
  const row = await reviewRepo.findReviewById(pool, reviewId);
  if (!row) throw new AppError('REVIEW_NOT_FOUND');
  return toAdminReview(row, await reviewRepo.listLegacyReplies(pool, reviewId));
}

/** Ẩn / hiện đánh giá -> tính lại điểm sao của sách */
export async function updateStatus(reviewId, status) {
  await withTransaction(async (conn) => {
    const review = await reviewRepo.findReviewById(conn, reviewId, { forUpdate: true });
    if (!review) throw new AppError('REVIEW_NOT_FOUND');
    await reviewRepo.updateReviewStatus(conn, reviewId, status);
    await reviewRepo.recalculateBookRating(conn, review.book_id);
  });
  return getReview(reviewId);
}

export async function reply(reviewId, replyText) {
  const review = await reviewRepo.findReviewById(pool, reviewId);
  if (!review) throw new AppError('REVIEW_NOT_FOUND');
  await reviewRepo.updateAdminReply(pool, reviewId, replyText);
  return getReview(reviewId);
}
