import { z } from 'zod';
import { UUID_PATTERN } from '../books/book.schemas.js';

export const cartItemIdSchema = z.string().trim().toLowerCase().regex(UUID_PATTERN, 'CART_ITEM_NOT_FOUND');

const quantity = z.coerce
  .number({ message: 'INVALID_QUANTITY' })
  .int('INVALID_QUANTITY')
  .min(1, 'INVALID_QUANTITY')
  .max(999, 'OUT_OF_STOCK');

/** Thêm vào giỏ: giống CartRequest.java */
export const addToCartSchema = z.object({
  bookId: z.string({ message: 'BOOK_ID_REQUIRED' }).trim().toLowerCase().regex(UUID_PATTERN, 'BOOK_NOT_FOUND'),
  quantity: quantity.default(1),
});

/** Đổi số lượng: giống CartQuantityUpdateRequest.java */
export const updateCartSchema = z.object({ quantity });
