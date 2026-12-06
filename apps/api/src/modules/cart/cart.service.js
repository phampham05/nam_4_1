import { AppError } from '../../common/errors/app-error.js';
import { pool, withTransaction } from '../../config/database.js';
import { findBookById } from '../books/book.repository.js';
import * as cartRepo from './cart.repository.js';

/** Sách đã bị xóa mềm thì coi như hết hàng (không mua được nữa) */
const availableStock = (row) => (row.deleted_at ? 0 : (row.stock ?? 0));

export function toCartItemView(row) {
  const unitPrice = Number(row.unit_price ?? 0);
  return {
    id: row.id,
    bookId: row.book_id,
    title: row.title,
    image: row.image,
    unitPrice,
    quantity: row.quantity,
    lineTotal: unitPrice * row.quantity,
    availableStock: availableStock(row),
  };
}

/** Giống CartResponse.java: { items, totalItems, totalQuantity, totalPrice } */
export async function getCart(userId, db = pool) {
  const items = (await cartRepo.listCartItems(db, userId)).map(toCartItemView);
  return {
    items,
    totalItems: items.length,
    totalQuantity: items.reduce((sum, i) => sum + i.quantity, 0),
    totalPrice: items.reduce((sum, i) => sum + i.lineTotal, 0),
  };
}

function ensureEnoughStock(quantity, stock) {
  if (stock === null || stock === undefined || quantity > stock) throw new AppError('OUT_OF_STOCK');
}

/** Thêm sách vào giỏ. Đã có trong giỏ -> cộng dồn số lượng (không vượt tồn kho) */
export async function addToCart(userId, { bookId, quantity }) {
  await withTransaction(async (conn) => {
    const book = await findBookById(conn, bookId);
    if (!book) throw new AppError('BOOK_NOT_FOUND');

    const existing = await cartRepo.findCartItemByBook(conn, userId, bookId);
    const newQuantity = (existing?.quantity ?? 0) + quantity;
    ensureEnoughStock(newQuantity, book.stock);

    if (existing) await cartRepo.updateCartQuantity(conn, userId, existing.id, newQuantity);
    else await cartRepo.insertCartItem(conn, userId, book, quantity);
  });
  return getCart(userId);
}

/** Chỉ sửa được dòng trong giỏ của CHÍNH MÌNH (chống IDOR) */
export async function updateQuantity(userId, itemId, quantity) {
  const item = await cartRepo.findCartItem(pool, userId, itemId);
  if (!item) throw new AppError('CART_ITEM_NOT_FOUND');
  ensureEnoughStock(quantity, availableStock(item));
  await cartRepo.updateCartQuantity(pool, userId, itemId, quantity);
  return getCart(userId);
}

export async function removeItem(userId, itemId) {
  const deleted = await cartRepo.deleteCartItem(pool, userId, itemId);
  if (deleted === 0) throw new AppError('CART_ITEM_NOT_FOUND');
  return getCart(userId);
}

export async function clear(userId) {
  await cartRepo.clearCart(pool, userId);
  return getCart(userId);
}
