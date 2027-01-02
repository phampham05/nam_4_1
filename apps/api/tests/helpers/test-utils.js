import { pool } from '../../src/config/database.js';

/** Mọi tài khoản do test tạo ra đều có đuôi email này -> dễ dọn dẹp, không đụng dữ liệu thật */
export const TEST_EMAIL_DOMAIN = '@it-test.local';

export function uniqueEmail(prefix) {
  const random = Math.random().toString(36).slice(2, 8);
  return `it_${prefix}_${Date.now()}_${random}${TEST_EMAIL_DOMAIN}`.toLowerCase();
}

/**
 * Xóa đơn hàng + giỏ hàng do test tạo ra (của tài khoản test HOẶC có chứa sách test).
 * Phải chạy TRƯỚC khi xóa user / sách vì có khóa ngoại. 30 đơn có sẵn trong DB không bị đụng tới.
 */
export async function cleanupTestOrders() {
  const emailPattern = `%${TEST_EMAIL_DOMAIN}`;
  const titlePattern = `${TEST_BOOK_PREFIX}%`;
  const [rows] = await pool.query(
    `SELECT DISTINCT o.id FROM orders o
     LEFT JOIN \`user\` u ON u.id = o.user_id
     LEFT JOIN order_items oi ON oi.order_id = o.id
     LEFT JOIN book b ON b.id = oi.book_id
     WHERE u.email LIKE ? OR b.title LIKE ?`,
    [emailPattern, titlePattern],
  );
  const ids = rows.map((r) => r.id);
  // Giao dịch ngân hàng giả lập của test (7B): nội dung luôn chứa TEST_TXN_MARK
  await pool.query('DELETE FROM bank_transaction WHERE content LIKE ?', [`%${TEST_TXN_MARK}%`]);
  if (ids.length > 0) {
    await pool.query('DELETE FROM bank_transaction WHERE order_id IN (?)', [ids]);
    await pool.query('DELETE FROM crypto_payment WHERE order_id IN (?)', [ids]); // thanh toán ETH (7D)
    await pool.query('DELETE FROM invoice_blockchain WHERE order_id IN (?)', [ids]); // hóa đơn bản chốt (5B)
    await pool.query('DELETE FROM payment_session WHERE order_id IN (?)', [ids]);
    await pool.query('DELETE FROM order_items WHERE order_id IN (?)', [ids]);
    await pool.query('DELETE FROM orders WHERE id IN (?)', [ids]);
  }
  await pool.query(
    `DELETE c FROM cart_item c
     LEFT JOIN \`user\` u ON u.id = c.user_id
     LEFT JOIN book b ON b.id = c.book_id
     WHERE u.email LIKE ? OR b.title LIKE ?`,
    [emailPattern, titlePattern],
  );
}

/** Xóa toàn bộ dữ liệu do test tạo ra */
export async function cleanupTestUsers() {
  await cleanupTestOrders();
  const pattern = `%${TEST_EMAIL_DOMAIN}`;
  await pool.query(
    'DELETE rt FROM refresh_token rt JOIN `user` u ON u.id = rt.user_id WHERE u.email LIKE ?',
    [pattern],
  );
  await pool.query('DELETE ur FROM user_roles ur JOIN `user` u ON u.id = ur.user_id WHERE u.email LIKE ?', [
    pattern,
  ]);
  await pool.query('DELETE FROM `user` WHERE email LIKE ?', [pattern]);
}

/** Gán thêm role cho tài khoản test (dùng để tạo ADMIN / STAFF giả lập) */
export async function grantRole(email, role) {
  await pool.query(
    'INSERT IGNORE INTO user_roles (user_id, roles_name) SELECT id, ? FROM `user` WHERE email = ?',
    [role, email],
  );
}

/** Lấy chuỗi "np_refresh=..." từ header Set-Cookie của response */
export function getRefreshCookie(res, name = 'np_refresh') {
  const raw = res.headers['set-cookie'];
  const cookies = Array.isArray(raw) ? raw : typeof raw === 'string' ? [raw] : [];
  const found = cookies.find((c) => c.startsWith(`${name}=`) && !c.startsWith(`${name}=;`));
  return found?.split(';')[0];
}

export function getSetCookieHeader(res) {
  const raw = res.headers['set-cookie'];
  return Array.isArray(raw) ? raw.join('\n') : String(raw ?? '');
}

/** Mọi sách do test tạo ra đều có tiền tố này trong tên -> dễ dọn dẹp, không đụng sách thật */
export const TEST_BOOK_PREFIX = '[IT-TEST]';
/** Đánh dấu nội dung chuyển khoản do test tạo (Giai đoạn 7B) */
export const TEST_TXN_MARK = 'ITTEST';

/** Xóa HẲN (không phải xóa mềm) các sách do test tạo ra */
export async function cleanupTestBooks() {
  await cleanupTestOrders();
  await pool.query('DELETE FROM book WHERE title LIKE ?', [`${TEST_BOOK_PREFIX}%`]);
}
