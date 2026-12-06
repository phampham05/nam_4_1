import crypto from 'node:crypto';

/**
 * Bảng `payment_session` (có sẵn từ bản Java): mỗi lần tạo mã QR chuyển khoản là 1 phiên.
 * Đơn chỉ dùng phiên MỚI NHẤT. Phiên hết hạn -> tạo phiên mới khi khách mở lại đơn.
 */

const SESSION_COLUMNS = `BIN_TO_UUID(id) AS id, BIN_TO_UUID(order_id) AS order_id, provider, status, amount,
  reference, qr_url, payment_url, provider_transaction_id, expires_at, confirmed_at, created_at`;

const placeholders = (ids) => ids.map(() => 'UUID_TO_BIN(?)').join(', ');

/**
 * Cột created_at chỉ lưu đến giây -> 2 phiên tạo trong cùng 1 giây (phiên cũ vừa hết hạn + phiên mới)
 * sẽ bằng nhau. Khi đó ưu tiên phiên đã thanh toán, rồi phiên đang chờ (phiên còn dùng được).
 */
const NEWEST_FIRST = "created_at DESC, FIELD(status, 'PENDING', 'SUCCEEDED') DESC, id DESC";
const NEWEST_LAST = "created_at ASC, FIELD(status, 'PENDING', 'SUCCEEDED') ASC, id ASC";

export async function findLatestSession(db, orderId) {
  const [rows] = await db.query(
    `SELECT ${SESSION_COLUMNS} FROM payment_session WHERE order_id = UUID_TO_BIN(?)
     ORDER BY ${NEWEST_FIRST} LIMIT 1`,
    [orderId],
  );
  return rows[0] ?? null;
}

/** Phiên mới nhất của nhiều đơn -> Map(orderId => session) */
export async function findLatestSessions(db, orderIds) {
  const map = new Map();
  if (orderIds.length === 0) return map;
  const [rows] = await db.query(
    `SELECT ${SESSION_COLUMNS} FROM payment_session WHERE order_id IN (${placeholders(orderIds)})
     ORDER BY ${NEWEST_LAST}`,
    orderIds,
  );
  rows.forEach((row) => map.set(row.order_id, row)); // dòng sau (mới hơn) ghi đè dòng trước
  return map;
}

export async function insertSession(db, { orderId, provider, amount, reference, qrUrl, expiresInMinutes }) {
  const id = crypto.randomUUID();
  await db.query(
    `INSERT INTO payment_session (id, order_id, provider, status, amount, reference, qr_url, callback_token,
       expires_at, created_at)
     VALUES (UUID_TO_BIN(?), UUID_TO_BIN(?), ?, 'PENDING', ?, ?, ?, ?,
       DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? MINUTE), UTC_TIMESTAMP())`,
    [id, orderId, provider, amount, reference, qrUrl, crypto.randomBytes(24).toString('hex'), expiresInMinutes],
  );
  return id;
}

export async function updateSessionStatus(db, sessionId, status, { providerTransactionId } = {}) {
  await db.query(
    `UPDATE payment_session
     SET status = ?, provider_transaction_id = COALESCE(?, provider_transaction_id),
         confirmed_at = IF(? = 'SUCCEEDED', UTC_TIMESTAMP(), confirmed_at)
     WHERE id = UUID_TO_BIN(?)`,
    [status, providerTransactionId ?? null, status, sessionId],
  );
}
