import { z } from 'zod';
import { UUID_PATTERN } from '../books/book.schemas.js';

export const reviewIdSchema = z.string().trim().toLowerCase().regex(UUID_PATTERN, 'REVIEW_NOT_FOUND');
export const bookIdParamSchema = z.string().trim().toLowerCase().regex(UUID_PATTERN, 'BOOK_NOT_FOUND');

/** Khách viết / sửa đánh giá: chỉ nhận số sao + nội dung (không nhận status, verifiedPurchase...) */
export const reviewBodySchema = z.object({
  rating: z.coerce.number({ message: 'Rating must be from 1 to 5' }).int('Rating must be from 1 to 5').min(1, 'Rating must be from 1 to 5').max(5, 'Rating must be from 1 to 5'),
  content: z
    .string({ message: 'Review content must not be blank' })
    .trim()
    .min(1, 'Review content must not be blank')
    .max(2000, 'Review content must not exceed 2000 characters'),
});

const upper = (value) => (typeof value === 'string' ? value.trim().toUpperCase() : value);

/** Admin chỉ chuyển giữa Hiện (APPROVED) và Ẩn (REJECTED) */
export const reviewStatusSchema = z.object({
  status: z.preprocess(upper, z.enum(['APPROVED', 'REJECTED'], { message: 'INVALID_REVIEW_STATUS' })),
});

/** Phản hồi của cửa hàng; chuỗi rỗng = xóa phản hồi */
export const adminReplySchema = z.object({
  reply: z
    .string({ message: 'Reply must be a string' })
    .trim()
    .max(2000, 'Reply must not exceed 2000 characters')
    .transform((v) => (v === '' ? null : v)),
});

const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

export const adminReviewQuerySchema = z.object({
  q: z.string().trim().max(100).optional().catch(undefined),
  status: z.preprocess(upper, z.enum(['PENDING', 'APPROVED', 'REJECTED']).optional()).catch(undefined),
  rating: z.coerce.number().int().min(1).max(5).optional().catch(undefined),
  page: z.coerce.number().int().catch(0).transform((n) => Math.max(n, 0)),
  size: z.coerce.number().int().catch(10).transform((n) => clamp(n, 1, 100)),
});
