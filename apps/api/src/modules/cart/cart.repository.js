import crypto from 'node:crypto';

/**
 * Truy vấn bảng `cart_item` (giỏ hàng). Mỗi người dùng chỉ có 1 dòng cho mỗi sách
 * (khóa duy nhất uk_user_book). Giá hiển thị lấy theo GIÁ HIỆN TẠI của sách.
 */

const CART_COLUMNS = `BIN_TO_UUID(c.id) AS id, BIN_TO_UUID(c.book_id) AS book_id, c.quantity,
  COALESCE(b.title, c.title) AS title, COALESCE(b.image, c.image) AS image,
  COALESCE(b.price, c.price) AS unit_price, b.stock, b.deleted_at`;

/**
 * `forUpdate`: khóa các dòng giỏ hàng khi đặt hàng (trong transaction).
 * Chỉ khóa bảng cart_item (OF c); dòng sách sẽ được khóa lần lượt khi trừ kho.
 */
export async function listCartItems(db, userId, { forUpdate = false } = {}) {
  const [rows] = await db.query(
    `SELECT ${CART_COLUMNS} FROM cart_item c JOIN book b ON b.id = c.book_id
     WHERE c.user_id = ? ORDER BY c.id ${forUpdate ? 'FOR UPDATE OF c' : ''}`,
    [userId],
  );
  return rows;
}

export async function findCartItem(db, userId, itemId) {
  const [rows] = await db.query(
    `SELECT ${CART_COLUMNS} FROM cart_item c JOIN book b ON b.id = c.book_id
     WHERE c.user_id = ? AND c.id = UUID_TO_BIN(?) LIMIT 1`,
    [userId, itemId],
  );
  return rows[0] ?? null;
}

export async function findCartItemByBook(db, userId, bookId) {
  const [rows] = await db.query(
    'SELECT BIN_TO_UUID(id) AS id, quantity FROM cart_item WHERE user_id = ? AND book_id = UUID_TO_BIN(?) LIMIT 1',
    [userId, bookId],
  );
  return rows[0] ?? null;
}

/** Lưu kèm tên, ảnh, giá tại thời điểm thêm (các cột NOT NULL của bảng cũ) */
export async function insertCartItem(db, userId, book, quantity) {
  await db.query(
    `INSERT INTO cart_item (id, user_id, book_id, quantity, title, image, price)
     VALUES (UUID_TO_BIN(?), ?, UUID_TO_BIN(?), ?, ?, ?, ?)`,
    [crypto.randomUUID(), userId, book.id, quantity, book.title ?? '', book.image ?? '', book.price ?? 0],
  );
}

export async function updateCartQuantity(db, userId, itemId, quantity) {
  await db.query('UPDATE cart_item SET quantity = ? WHERE user_id = ? AND id = UUID_TO_BIN(?)', [
    quantity,
    userId,
    itemId,
  ]);
}

/** Trả về số dòng đã xóa (0 = không có / không phải của người này) */
export async function deleteCartItem(db, userId, itemId) {
  const [result] = await db.query('DELETE FROM cart_item WHERE user_id = ? AND id = UUID_TO_BIN(?)', [userId, itemId]);
  return result.affectedRows;
}

export async function clearCart(db, userId) {
  await db.query('DELETE FROM cart_item WHERE user_id = ?', [userId]);
}
