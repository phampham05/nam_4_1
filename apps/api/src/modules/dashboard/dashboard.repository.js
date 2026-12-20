/** Các truy vấn thống kê cho Dashboard (chỉ ĐỌC dữ liệu) */

// Chuyển giờ UTC trong DB sang giờ Việt Nam (không cần bảng múi giờ của MySQL)
const VN_TIME = "CONVERT_TZ(o.created_at, '+00:00', '+07:00')";

/** Doanh thu = đơn ĐÃ THANH TOÁN và không bị hủy, nhóm theo ngày / tháng đặt hàng (giờ Việt Nam) */
export async function revenueSeries(db, { from, unit }) {
  const format = unit === 'month' ? '%Y-%m' : '%Y-%m-%d';
  const [rows] = await db.query(
    `SELECT DATE_FORMAT(${VN_TIME}, '${format}') AS period,
       SUM(o.total_price) AS revenue, COUNT(*) AS orders
     FROM orders o
     WHERE o.created_at >= ? AND o.payment_status = 'PAID' AND o.status <> 'CANCELLED'
     GROUP BY period`,
    [from],
  );
  return rows;
}

/** Tổng số đơn mới trong khoảng (mọi trạng thái trừ đã hủy) */
export async function countOrdersSince(db, from) {
  const [[row]] = await db.query("SELECT COUNT(*) AS total FROM orders WHERE created_at >= ? AND status <> 'CANCELLED'", [from]);
  return Number(row.total);
}

/** Sách bán chạy: tổng số lượng trong các đơn đã thanh toán, chưa hủy */
export async function topBooks(db, { from, limit }) {
  const [rows] = await db.query(
    `SELECT BIN_TO_UUID(oi.book_id) AS book_id, MAX(oi.title) AS title, b.image, b.stock, b.deleted_at,
       SUM(oi.quantity) AS sold, SUM(oi.quantity * oi.price) AS revenue
     FROM order_items oi
     JOIN orders o ON o.id = oi.order_id
     LEFT JOIN book b ON b.id = oi.book_id
     WHERE o.payment_status = 'PAID' AND o.status <> 'CANCELLED' AND o.created_at >= ?
     GROUP BY oi.book_id, b.image, b.stock, b.deleted_at
     ORDER BY sold DESC, revenue DESC
     LIMIT ?`,
    [from, limit],
  );
  return rows;
}

/** Sách sắp hết / đã hết (chưa bị xóa), ít hàng nhất lên đầu */
export async function lowStockBooks(db, { threshold, limit }) {
  const [rows] = await db.query(
    `SELECT BIN_TO_UUID(id) AS id, title, image, COALESCE(stock, 0) AS stock
     FROM book WHERE deleted_at IS NULL AND COALESCE(stock, 0) < ?
     ORDER BY COALESCE(stock, 0) ASC, title ASC LIMIT ?`,
    [threshold, limit],
  );
  return rows;
}

/** Việc cần làm: đếm nhanh các thứ đang chờ admin xử lý */
export async function todoCounts(db) {
  const [[orders]] = await db.query(
    `SELECT COALESCE(SUM(status = 'PENDING'), 0) AS pending,
       COALESCE(SUM(status = 'PENDING_PAYMENT' AND payment_method = 'BANK_TRANSFER' AND payment_status = 'PENDING'), 0) AS transfer,
       COALESCE(SUM(status = 'CONFIRMED'), 0) AS to_ship
     FROM orders`,
  );
  const [[reviews]] = await db.query(
    `SELECT COALESCE(SUM(created_at >= DATE_SUB(UTC_TIMESTAMP(), INTERVAL 7 DAY)), 0) AS recent,
       COALESCE(SUM(status = 'APPROVED' AND admin_reply IS NULL), 0) AS unanswered
     FROM review`,
  );
  const [[contacts]] = await db.query("SELECT COUNT(*) AS total FROM contact_message WHERE status = 'NEW'");
  return {
    newContacts: Number(contacts.total),
    pendingOrders: Number(orders.pending),
    awaitingTransfer: Number(orders.transfer),
    ordersToShip: Number(orders.to_ship),
    newReviews: Number(reviews.recent),
    unansweredReviews: Number(reviews.unanswered),
  };
}
