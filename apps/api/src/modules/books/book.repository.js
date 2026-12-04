import crypto from 'node:crypto';

/**
 * Truy vấn bảng `book`.
 * - Cột id là BINARY(16) (UUID do Hibernate tạo) -> dùng BIN_TO_UUID / UUID_TO_BIN của MySQL 8.
 * - deleted_at IS NULL: sách đang bán; khác NULL: sách đã xóa mềm (thùng rác).
 */

const BOOK_COLUMNS = `BIN_TO_UUID(id) AS id, title, description, author, category, image,
  price, rating, stock, deleted_at`;

/** Sắp xếp: chỉ cho phép các giá trị trong danh sách này (giống resolveSort() của bản Java) */
export const BOOK_SORTS = Object.freeze({
  popular: 'rating DESC, title ASC',
  rating: 'rating DESC, title ASC',
  price_asc: 'price ASC, title ASC',
  price_desc: 'price DESC, title ASC',
  title_asc: 'title ASC',
  title_desc: 'title DESC',
});

/** Escape ký tự đặc biệt của LIKE (% và _) để người dùng gõ "50%" không bị hiểu thành ký tự đại diện */
export const escapeLike = (value) => value.replace(/[\\%_]/g, (c) => `\\${c}`);

/** Tạo chuỗi "UUID_TO_BIN(?), UUID_TO_BIN(?), ..." cho mệnh đề IN */
const idPlaceholders = (ids) => ids.map(() => 'UUID_TO_BIN(?)').join(', ');

/** Chuyển 1 dòng DB thành dữ liệu trả ra API (cùng tên field với entity Book.java + description) */
export function toBookView(row, { includeDeletedAt = false } = {}) {
  const view = {
    id: row.id,
    title: row.title,
    author: row.author,
    category: row.category,
    price: row.price === null ? null : Number(row.price), // DECIMAL được mysql2 trả về dạng chuỗi
    rating: Number(row.rating ?? 0),
    stock: row.stock,
    image: row.image,
    description: row.description ?? null,
  };
  if (includeDeletedAt) view.deletedAt = row.deleted_at;
  return view;
}

function buildFilters({ q, category, deleted = false }) {
  const where = [deleted ? 'deleted_at IS NOT NULL' : 'deleted_at IS NULL'];
  const params = [];

  if (q) {
    const like = `%${escapeLike(q.toLowerCase())}%`;
    where.push('(LOWER(title) LIKE ? OR LOWER(author) LIKE ?)');
    params.push(like, like);
  }
  if (category) {
    where.push('LOWER(category) = ?');
    params.push(category.toLowerCase());
  }
  return { sql: `WHERE ${where.join(' AND ')}`, params };
}

/** Phân trang phía server: trả về { rows, total } */
export async function listBooks(db, { q, category, sort = 'popular', page = 0, size = 12, deleted = false }) {
  const { sql, params } = buildFilters({ q, category, deleted });
  const orderBy = deleted ? 'deleted_at DESC' : (BOOK_SORTS[sort] ?? BOOK_SORTS.popular);

  const [[{ total }]] = await db.query(`SELECT COUNT(*) AS total FROM book ${sql}`, params);
  const [rows] = await db.query(
    `SELECT ${BOOK_COLUMNS} FROM book ${sql} ORDER BY ${orderBy} LIMIT ? OFFSET ?`,
    [...params, size, page * size],
  );
  return { rows, total: Number(total) };
}

/** Lấy danh sách để export: theo danh sách id, hoặc theo bộ lọc (không phân trang) */
export async function listBooksForExport(db, { ids, q, category, limit = 10000 }) {
  if (ids?.length) {
    const [rows] = await db.query(
      `SELECT ${BOOK_COLUMNS} FROM book
       WHERE deleted_at IS NULL AND id IN (${idPlaceholders(ids)}) ORDER BY title`,
      ids,
    );
    return rows;
  }
  const { sql, params } = buildFilters({ q, category });
  const [rows] = await db.query(`SELECT ${BOOK_COLUMNS} FROM book ${sql} ORDER BY title LIMIT ?`, [
    ...params,
    limit,
  ]);
  return rows;
}

export async function findBookById(db, id, { includeDeleted = false } = {}) {
  const [rows] = await db.query(
    `SELECT ${BOOK_COLUMNS} FROM book WHERE id = UUID_TO_BIN(?)
     ${includeDeleted ? '' : 'AND deleted_at IS NULL'} LIMIT 1`,
    [id],
  );
  return rows[0] ?? null;
}

export async function findBooksByIds(db, ids) {
  if (ids.length === 0) return [];
  const [rows] = await db.query(
    `SELECT ${BOOK_COLUMNS} FROM book WHERE deleted_at IS NULL AND id IN (${idPlaceholders(ids)})`,
    ids,
  );
  return rows;
}

/** Trạng thái của các id (dùng khi import): Map<id, { deleted: boolean }> */
export async function findBookStates(db, ids) {
  const result = new Map();
  if (ids.length === 0) return result;
  const [rows] = await db.query(
    `SELECT BIN_TO_UUID(id) AS id, deleted_at FROM book WHERE id IN (${idPlaceholders(ids)})`,
    ids,
  );
  rows.forEach((r) => result.set(String(r.id).toLowerCase(), { deleted: r.deleted_at !== null }));
  return result;
}

/**
 * Số liệu tổng quan cho trang quản trị.
 * "Sắp hết" = còn 1-9 cuốn (cùng quy ước với nhãn tình trạng kho trên giao diện).
 */
export async function getBookStats(db) {
  const [[active]] = await db.query(
    `SELECT COUNT(*) AS total,
            COALESCE(SUM(stock BETWEEN 1 AND 9), 0) AS low_stock,
            COALESCE(SUM(COALESCE(stock, 0) = 0), 0) AS out_of_stock,
            COALESCE(SUM(COALESCE(stock, 0)), 0) AS total_stock,
            COALESCE(SUM(price * COALESCE(stock, 0)), 0) AS inventory_value
     FROM book WHERE deleted_at IS NULL`,
  );
  const [[trash]] = await db.query('SELECT COUNT(*) AS deleted FROM book WHERE deleted_at IS NOT NULL');

  // SUM/COUNT của MySQL có thể trả về dạng chuỗi -> đổi sang số
  return {
    totalBooks: Number(active.total),
    lowStock: Number(active.low_stock),
    outOfStock: Number(active.out_of_stock),
    totalStock: Number(active.total_stock),
    inventoryValue: Number(active.inventory_value),
    deletedBooks: Number(trash.deleted),
  };
}

export async function listCategories(db) {
  const [rows] = await db.query(
    `SELECT DISTINCT category FROM book
     WHERE deleted_at IS NULL AND category IS NOT NULL AND category <> '' ORDER BY category`,
  );
  return rows.map((r) => r.category);
}

/** Thêm sách mới, trả về id vừa tạo */
export async function insertBook(db, book) {
  const id = crypto.randomUUID();
  await db.query(
    `INSERT INTO book (id, title, description, author, category, image, price, rating, stock)
     VALUES (UUID_TO_BIN(?), ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      book.title,
      book.description ?? null,
      book.author ?? null,
      book.category ?? null,
      book.image ?? null,
      book.price,
      book.rating ?? 0,
      book.stock ?? 0,
    ],
  );
  return id;
}

/** Cập nhật toàn bộ thông tin sách (giống update() của bản Java). Trả về số dòng bị ảnh hưởng. */
export async function updateBook(db, id, book) {
  const [result] = await db.query(
    `UPDATE book SET title = ?, description = ?, author = ?, category = ?, image = ?,
       price = ?, rating = ?, stock = ?
     WHERE id = UUID_TO_BIN(?) AND deleted_at IS NULL`,
    [
      book.title,
      book.description ?? null,
      book.author ?? null,
      book.category ?? null,
      book.image ?? null,
      book.price,
      book.rating ?? 0,
      book.stock ?? 0,
      id,
    ],
  );
  return result.affectedRows;
}

/** Xóa mềm: chỉ ghi thời điểm xóa, KHÔNG xóa dữ liệu (đơn hàng cũ vẫn tham chiếu được) */
export async function softDeleteBooks(db, ids) {
  if (ids.length === 0) return 0;
  const [result] = await db.query(
    `UPDATE book SET deleted_at = UTC_TIMESTAMP(6)
     WHERE deleted_at IS NULL AND id IN (${idPlaceholders(ids)})`,
    ids,
  );
  return result.affectedRows;
}

export async function restoreBooks(db, ids) {
  if (ids.length === 0) return 0;
  const [result] = await db.query(
    `UPDATE book SET deleted_at = NULL WHERE deleted_at IS NOT NULL AND id IN (${idPlaceholders(ids)})`,
    ids,
  );
  return result.affectedRows;
}
