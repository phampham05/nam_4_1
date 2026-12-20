import crypto from 'node:crypto';
import { escapeLike } from '../books/book.repository.js';

/**
 * Bảng `review` (có sẵn của bản Java). Trạng thái: APPROVED = đang hiện, REJECTED = admin đã ẩn,
 * PENDING = dữ liệu cũ (bản Node.js không tạo mới trạng thái này).
 */

const REVIEW_COLUMNS = `BIN_TO_UUID(r.id) AS id, BIN_TO_UUID(r.book_id) AS book_id, r.user_id, r.rating, r.content,
  r.status, r.verified_purchase, r.admin_reply, r.customer_reply, r.created_at, r.updated_at, r.replied_at,
  r.customer_replied_at, u.email AS user_email, u.full_name AS user_name, b.title AS book_title, b.image AS book_image`;

const FROM_REVIEWS = 'FROM review r LEFT JOIN `user` u ON u.id = r.user_id LEFT JOIN book b ON b.id = r.book_id';

export async function listApprovedByBook(db, bookId) {
  const [rows] = await db.query(
    `SELECT ${REVIEW_COLUMNS} ${FROM_REVIEWS}
     WHERE r.book_id = UUID_TO_BIN(?) AND r.status = 'APPROVED' ORDER BY r.created_at DESC`,
    [bookId],
  );
  return rows;
}

/** Điểm trung bình + số lượng theo từng mức sao (chỉ đánh giá đang hiện) */
export async function getBookRatingSummary(db, bookId) {
  const [rows] = await db.query(
    `SELECT rating, COUNT(*) AS total FROM review
     WHERE book_id = UUID_TO_BIN(?) AND status = 'APPROVED' GROUP BY rating`,
    [bookId],
  );
  const distribution = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let count = 0;
  let sum = 0;
  for (const row of rows) {
    const total = Number(row.total);
    distribution[row.rating] = total;
    count += total;
    sum += row.rating * total;
  }
  return { average: count ? Math.round((sum / count) * 10) / 10 : 0, count, distribution };
}

export async function findReviewById(db, reviewId, { forUpdate = false } = {}) {
  const [rows] = await db.query(
    `SELECT ${REVIEW_COLUMNS} ${FROM_REVIEWS} WHERE r.id = UUID_TO_BIN(?) LIMIT 1 ${forUpdate ? 'FOR UPDATE OF r' : ''}`,
    [reviewId],
  );
  return rows[0] ?? null;
}

export async function findUserReviewForBook(db, userId, bookId) {
  const [rows] = await db.query(
    `SELECT ${REVIEW_COLUMNS} ${FROM_REVIEWS} WHERE r.book_id = UUID_TO_BIN(?) AND r.user_id = ? LIMIT 1`,
    [bookId, userId],
  );
  return rows[0] ?? null;
}

/** Đã mua = có ít nhất 1 đơn HOÀN THÀNH (đã giao) chứa cuốn sách này */
export async function hasCompletedPurchase(db, userId, bookId) {
  const [rows] = await db.query(
    `SELECT 1 FROM orders o JOIN order_items oi ON oi.order_id = o.id
     WHERE o.user_id = ? AND o.status = 'COMPLETED' AND oi.book_id = UUID_TO_BIN(?) LIMIT 1`,
    [userId, bookId],
  );
  return rows.length > 0;
}

export async function insertReview(db, { userId, bookId, rating, content }) {
  const id = crypto.randomUUID();
  await db.query(
    `INSERT INTO review (id, book_id, user_id, rating, content, status, verified_purchase, created_at, updated_at)
     VALUES (UUID_TO_BIN(?), UUID_TO_BIN(?), ?, ?, ?, 'APPROVED', b'1', UTC_TIMESTAMP(6), UTC_TIMESTAMP(6))`,
    [id, bookId, userId, rating, content],
  );
  return id;
}

export async function updateReviewContent(db, reviewId, { rating, content }) {
  await db.query('UPDATE review SET rating = ?, content = ?, updated_at = UTC_TIMESTAMP(6) WHERE id = UUID_TO_BIN(?)', [
    rating,
    content,
    reviewId,
  ]);
}

export async function updateReviewStatus(db, reviewId, status) {
  await db.query('UPDATE review SET status = ?, updated_at = UTC_TIMESTAMP(6) WHERE id = UUID_TO_BIN(?)', [status, reviewId]);
}

/** reply = null -> xóa phản hồi của cửa hàng */
export async function updateAdminReply(db, reviewId, reply) {
  await db.query(
    `UPDATE review SET admin_reply = ?, replied_at = IF(? IS NULL, NULL, UTC_TIMESTAMP(6)), updated_at = UTC_TIMESTAMP(6)
     WHERE id = UUID_TO_BIN(?)`,
    [reply, reply, reviewId],
  );
}

export async function deleteReview(db, reviewId) {
  // review_reply có ON DELETE CASCADE -> tự xóa theo
  await db.query('DELETE FROM review WHERE id = UUID_TO_BIN(?)', [reviewId]);
}

/**
 * Điểm sao của sách = trung bình các đánh giá đang hiện (làm tròn 1 chữ số).
 * Sách chưa có đánh giá nào đang hiện -> GIỮ NGUYÊN điểm cũ (dữ liệu nhập sẵn từ bản Java).
 */
export async function recalculateBookRating(db, bookId) {
  await db.query(
    `UPDATE book SET rating = COALESCE(
       (SELECT ROUND(AVG(r.rating), 1) FROM review r WHERE r.book_id = UUID_TO_BIN(?) AND r.status = 'APPROVED'),
       rating)
     WHERE id = UUID_TO_BIN(?)`,
    [bookId, bookId],
  );
}

function buildAdminFilters({ q, status, rating }) {
  const where = [];
  const params = [];
  if (status) {
    where.push('r.status = ?');
    params.push(status);
  }
  if (rating) {
    where.push('r.rating = ?');
    params.push(rating);
  }
  if (q) {
    const like = `%${escapeLike(q.toLowerCase())}%`;
    where.push('(LOWER(b.title) LIKE ? OR LOWER(u.email) LIKE ? OR LOWER(u.full_name) LIKE ? OR LOWER(r.content) LIKE ?)');
    params.push(like, like, like, like);
  }
  return { sql: where.length ? `WHERE ${where.join(' AND ')}` : '', params };
}

export async function listReviewsAdmin(db, { page, size, ...filters }) {
  const { sql, params } = buildAdminFilters(filters);
  const [[{ total }]] = await db.query(`SELECT COUNT(*) AS total ${FROM_REVIEWS} ${sql}`, params);
  const [rows] = await db.query(`SELECT ${REVIEW_COLUMNS} ${FROM_REVIEWS} ${sql} ORDER BY r.created_at DESC LIMIT ? OFFSET ?`, [
    ...params,
    size,
    page * size,
  ]);
  return { rows, total: Number(total) };
}

export async function getAdminSummary(db) {
  const [[row]] = await db.query(
    `SELECT COUNT(*) AS total,
       COALESCE(SUM(status = 'APPROVED'), 0) AS approved,
       COALESCE(SUM(status = 'REJECTED'), 0) AS rejected,
       COALESCE(SUM(status = 'PENDING'), 0) AS pending,
       COALESCE(SUM(created_at >= DATE_SUB(UTC_TIMESTAMP(), INTERVAL 7 DAY)), 0) AS last7,
       COALESCE(SUM(status = 'APPROVED' AND admin_reply IS NULL), 0) AS unanswered,
       ROUND(COALESCE(AVG(CASE WHEN status = 'APPROVED' THEN rating END), 0), 1) AS average
     FROM review`,
  );
  return {
    totalReviews: Number(row.total),
    approvedReviews: Number(row.approved),
    hiddenReviews: Number(row.rejected),
    pendingReviews: Number(row.pending),
    newLast7Days: Number(row.last7),
    unansweredReviews: Number(row.unanswered),
    averageRating: Number(row.average),
  };
}

/** Thảo luận cũ (bảng review_reply của bản Java) - chỉ để XEM, bản Node.js không thêm mới */
export async function listLegacyReplies(db, reviewId) {
  const [rows] = await db.query(
    `SELECT BIN_TO_UUID(rr.id) AS id, rr.content, rr.created_at, u.email AS user_email, u.full_name AS user_name
     FROM review_reply rr LEFT JOIN \`user\` u ON u.id = rr.user_id
     WHERE rr.review_id = UUID_TO_BIN(?) ORDER BY rr.created_at`,
    [reviewId],
  );
  return rows;
}
