import { escapeLike } from '../books/book.repository.js';

/**
 * Truy vấn bảng `orders` + `order_items` (đơn hàng = hóa đơn).
 * Cột id là BINARY(16) -> BIN_TO_UUID / UUID_TO_BIN. Thời gian lưu theo giờ UTC.
 */

const ORDER_COLUMNS = `BIN_TO_UUID(o.id) AS id, o.user_id, u.email AS customer_email,
  u.full_name AS customer_name, o.total_price, o.status, o.phone, o.address, o.latitude, o.longitude,
  o.payment_method, o.payment_status, o.payment_reference, o.created_at, o.paid_at`;

const FROM_ORDERS = 'FROM orders o LEFT JOIN `user` u ON u.id = o.user_id';

const placeholders = (ids) => ids.map(() => 'UUID_TO_BIN(?)').join(', ');

export async function insertOrder(db, order) {
  await db.query(
    `INSERT INTO orders (id, user_id, phone, address, latitude, longitude, status, payment_method,
       payment_status, payment_reference, total_price, created_at)
     VALUES (UUID_TO_BIN(?), ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(6))`,
    [
      order.id,
      order.userId,
      order.phone,
      order.address,
      order.latitude ?? null,
      order.longitude ?? null,
      order.status,
      order.paymentMethod,
      order.paymentStatus,
      order.paymentReference ?? null,
      order.totalPrice,
    ],
  );
}

/** items: [{ id, bookId, title, image, price, quantity }] - lưu lại tên, ảnh, giá tại thời điểm mua */
export async function insertOrderItems(db, orderId, items) {
  if (items.length === 0) return;
  const values = items.map(() => '(UUID_TO_BIN(?), UUID_TO_BIN(?), UUID_TO_BIN(?), ?, ?, ?, ?)').join(', ');
  const params = items.flatMap((i) => [i.id, orderId, i.bookId, i.title, i.image, i.price, i.quantity]);
  await db.query(`INSERT INTO order_items (id, order_id, book_id, title, image, price, quantity) VALUES ${values}`, params);
}

/**
 * Trừ tồn kho NGUYÊN TỬ: chỉ trừ khi còn đủ hàng (stock >= quantity) trong 1 câu UPDATE.
 * 2 người cùng mua cuốn cuối -> MySQL khóa dòng, người sau thấy stock = 0 -> affectedRows = 0.
 * Trả về true nếu trừ thành công.
 */
export async function decrementStock(db, bookId, quantity) {
  const [result] = await db.query(
    `UPDATE book SET stock = stock - ?
     WHERE id = UUID_TO_BIN(?) AND deleted_at IS NULL AND stock IS NOT NULL AND stock >= ?`,
    [quantity, bookId, quantity],
  );
  return result.affectedRows === 1;
}

/** Hủy đơn -> cộng trả số lượng của từng sách trong đơn về kho */
export async function restoreStockForOrder(db, orderId) {
  await db.query(
    `UPDATE book b
     JOIN (SELECT book_id, SUM(quantity) AS qty FROM order_items WHERE order_id = UUID_TO_BIN(?) GROUP BY book_id) oi
       ON oi.book_id = b.id
     SET b.stock = COALESCE(b.stock, 0) + oi.qty`,
    [orderId],
  );
}

/**
 * Tìm 1 đơn. Truyền userId -> chỉ tìm trong đơn CỦA NGƯỜI ĐÓ (chống IDOR:
 * đoán được id đơn của người khác cũng chỉ nhận về "không tìm thấy").
 * forUpdate -> khóa dòng đơn để 2 thao tác cùng lúc không đè lên nhau.
 */
export async function findOrder(db, orderId, { userId, forUpdate = false } = {}) {
  const params = [orderId];
  let sql = `SELECT ${ORDER_COLUMNS} ${FROM_ORDERS} WHERE o.id = UUID_TO_BIN(?)`;
  if (userId !== undefined) {
    sql += ' AND o.user_id = ?';
    params.push(userId);
  }
  const [rows] = await db.query(`${sql} LIMIT 1 ${forUpdate ? 'FOR UPDATE OF o' : ''}`, params);
  return rows[0] ?? null;
}

export async function listOrdersByUser(db, userId) {
  const [rows] = await db.query(
    `SELECT ${ORDER_COLUMNS} ${FROM_ORDERS} WHERE o.user_id = ? ORDER BY o.created_at DESC`,
    [userId],
  );
  return rows;
}

function buildAdminFilters({ q, status, paymentStatus, paymentMethod }) {
  const where = [];
  const params = [];
  if (status) {
    where.push('o.status = ?');
    params.push(status);
  }
  if (paymentStatus) {
    where.push('o.payment_status = ?');
    params.push(paymentStatus);
  }
  if (paymentMethod) {
    where.push('o.payment_method = ?');
    params.push(paymentMethod);
  }
  if (q) {
    // Tìm theo mã đơn (DH-1A2B3C4D), email, tên khách hoặc số điện thoại
    const code = q.replace(/^DH-/i, '').replace(/[^0-9a-f]/gi, '').toUpperCase();
    const like = `%${escapeLike(q.toLowerCase())}%`;
    const conditions = ['LOWER(u.email) LIKE ?', 'LOWER(u.full_name) LIKE ?', 'o.phone LIKE ?'];
    params.push(like, like, like);
    if (code.length >= 4) {
      conditions.push('HEX(o.id) LIKE ?');
      params.push(`${code}%`);
    }
    where.push(`(${conditions.join(' OR ')})`);
  }
  return { sql: where.length ? `WHERE ${where.join(' AND ')}` : '', params };
}

/** Danh sách đơn cho admin: lọc + phân trang phía server, mới nhất lên đầu */
export async function listOrdersAdmin(db, { page, size, ...filters }) {
  const { sql, params } = buildAdminFilters(filters);
  const [[{ total }]] = await db.query(`SELECT COUNT(*) AS total ${FROM_ORDERS} ${sql}`, params);
  const [rows] = await db.query(
    `SELECT ${ORDER_COLUMNS} ${FROM_ORDERS} ${sql} ORDER BY o.created_at DESC LIMIT ? OFFSET ?`,
    [...params, size, page * size],
  );
  return { rows, total: Number(total) };
}

/** Lấy sản phẩm của nhiều đơn trong 1 câu truy vấn -> Map(orderId => items[]) */
export async function listItemsByOrderIds(db, orderIds) {
  const map = new Map(orderIds.map((id) => [id, []]));
  if (orderIds.length === 0) return map;
  const [rows] = await db.query(
    `SELECT BIN_TO_UUID(id) AS id, BIN_TO_UUID(order_id) AS order_id, BIN_TO_UUID(book_id) AS book_id,
       title, image, price, quantity
     FROM order_items WHERE order_id IN (${placeholders(orderIds)}) ORDER BY title`,
    orderIds,
  );
  rows.forEach((row) => map.get(row.order_id)?.push(row));
  return map;
}

/** Cập nhật trạng thái đơn / thanh toán. Chỉ đổi những field được truyền vào. */
export async function updateOrder(db, orderId, changes) {
  const columns = {
    status: 'status',
    paymentStatus: 'payment_status',
    paymentReference: 'payment_reference',
  };
  const sets = [];
  const params = [];
  for (const [key, column] of Object.entries(columns)) {
    if (changes[key] !== undefined) {
      sets.push(`${column} = ?`);
      params.push(changes[key]);
    }
  }
  if (changes.markPaidNow) sets.push('paid_at = COALESCE(paid_at, UTC_TIMESTAMP(6))');
  if (sets.length === 0) return;
  await db.query(`UPDATE orders SET ${sets.join(', ')} WHERE id = UUID_TO_BIN(?)`, [...params, orderId]);
}

/** Số liệu nhanh cho trang admin */
export async function getOrderStats(db) {
  const [[row]] = await db.query(
    `SELECT COUNT(*) AS total,
       COALESCE(SUM(status IN ('PENDING','PENDING_PAYMENT')), 0) AS waiting,
       COALESCE(SUM(status = 'PENDING_PAYMENT' AND payment_method = 'BANK_TRANSFER' AND payment_status = 'PENDING'), 0) AS awaiting_transfer,
       COALESCE(SUM(status = 'SHIPPING'), 0) AS shipping,
       COALESCE(SUM(status = 'COMPLETED'), 0) AS completed,
       COALESCE(SUM(status = 'CANCELLED'), 0) AS cancelled,
       COALESCE(SUM(CASE WHEN payment_status = 'PAID' AND status <> 'CANCELLED' THEN total_price ELSE 0 END), 0) AS revenue
     FROM orders`,
  );
  return {
    totalOrders: Number(row.total),
    waitingOrders: Number(row.waiting),
    awaitingTransfer: Number(row.awaiting_transfer),
    shippingOrders: Number(row.shipping),
    completedOrders: Number(row.completed),
    cancelledOrders: Number(row.cancelled),
    revenue: Number(row.revenue),
  };
}

/** Thông tin cửa hàng in trên hóa đơn (bảng system_settings có sẵn của bản Java) */
export async function getStoreInfo(db) {
  const [rows] = await db.query('SELECT store_name, office_address, support_phone FROM system_settings ORDER BY id LIMIT 1');
  const row = rows[0];
  return {
    name: row?.store_name || 'N&P Bookstore',
    address: row?.office_address || '',
    phone: row?.support_phone || '',
  };
}
