import { z } from 'zod';
import { BOOK_SORTS } from './book.repository.js';

/** UUID dạng 8-4-4-4-12 (chấp nhận mọi phiên bản UUID, kể cả id do Hibernate tạo) */
export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (value) => typeof value === 'string' && UUID_PATTERN.test(value);

export const bookIdSchema = z.string().trim().toLowerCase().regex(UUID_PATTERN, 'Book id is invalid');

const optionalText = (max) => z.string().trim().max(max).nullish();

/** Dữ liệu sách khi thêm / sửa (thay cho việc nhận thẳng entity Book như bản Java) */
export const bookSchema = z.object({
  title: z.string({ message: 'Title is required' }).trim().min(1, 'Title is required').max(255),
  author: optionalText(255),
  category: optionalText(255),
  description: optionalText(5000),
  price: z.coerce
    .number({ message: 'Price must be a number' })
    .min(0, 'Price must be greater than or equal to 0')
    .max(1_000_000_000, 'Price is too large'),
  rating: z.coerce.number().min(0, 'Rating must be between 0 and 5').max(5, 'Rating must be between 0 and 5').default(0),
  stock: z.coerce.number().int('Stock must be an integer').min(0, 'Stock must be >= 0').max(1_000_000).default(0),
  // Chỉ chấp nhận link http(s) -> chặn link "javascript:..." (XSS)
  image: z
    .string()
    .trim()
    .max(255)
    .regex(/^https?:\/\/\S+$/i, 'Image must be an http(s) URL')
    .nullish(),
});

/** 1 dòng trong file import: giống bookSchema, có thêm id (có id -> cập nhật, không có -> thêm mới) */
export const bookImportRowSchema = bookSchema.extend({
  id: bookIdSchema.optional(),
});

export const bookIdsSchema = z.object({
  ids: z.array(bookIdSchema).min(1, 'ids must not be empty').max(200, 'At most 200 books at a time'),
});

const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

/** Tham số danh sách sách: giống bản Java (page bắt đầu từ 0, size tối đa 100) */
export const bookListQuerySchema = z.object({
  q: z.string().trim().max(100).optional().catch(undefined),
  category: z.string().trim().max(255).optional().catch(undefined),
  sort: z.enum(Object.keys(BOOK_SORTS)).catch('popular'),
  page: z.coerce.number().int().catch(0).transform((n) => Math.max(n, 0)),
  size: z.coerce.number().int().catch(12).transform((n) => clamp(n, 1, 100)),
});

export const exportQuerySchema = z.object({
  format: z.enum(['xlsx', 'json', 'xml'], { message: 'format must be xlsx, json or xml' }),
  // ids=a,b,c -> chỉ xuất những sách đã chọn; bỏ trống -> xuất theo bộ lọc q/category
  ids: z
    .string()
    .optional()
    .transform((value) => (value ? value.split(',').map((v) => v.trim().toLowerCase()).filter(Boolean) : []))
    .pipe(z.array(z.string().regex(UUID_PATTERN, 'Book id is invalid')).max(1000)),
  q: z.string().trim().max(100).optional(),
  category: z.string().trim().max(255).optional(),
});
