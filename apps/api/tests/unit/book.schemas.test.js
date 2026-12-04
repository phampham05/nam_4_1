import { describe, expect, it } from 'vitest';
import { escapeLike } from '../../src/modules/books/book.repository.js';
import {
  bookIdsSchema,
  bookListQuerySchema,
  bookSchema,
  exportQuerySchema,
} from '../../src/modules/books/book.schemas.js';

const firstError = (schema, input) => {
  const result = schema.safeParse(input);
  expect(result.success).toBe(false);
  return result.error.issues[0].message;
};

describe('Validation sách (unit)', () => {
  it('Dữ liệu hợp lệ: tự chuyển chuỗi số thành số, gán mặc định rating/stock = 0', () => {
    const book = bookSchema.parse({ title: '  Sách A ', price: '76000', id: 'hack', deleted_at: 'x' });
    expect(book.title).toBe('Sách A');
    expect(book.price).toBe(76000);
    expect(book.rating).toBe(0);
    expect(book.stock).toBe(0);
    // Field lạ bị loại bỏ (chống mass assignment)
    expect(book).not.toHaveProperty('id');
    expect(book).not.toHaveProperty('deleted_at');
  });

  it('Thiếu tên sách -> lỗi', () => {
    expect(firstError(bookSchema, { title: '   ', price: 1 })).toBe('Title is required');
  });

  it('Giá âm / rating > 5 / tồn kho lẻ -> lỗi', () => {
    expect(firstError(bookSchema, { title: 'A', price: -1 })).toMatch(/Price/);
    expect(firstError(bookSchema, { title: 'A', price: 1, rating: 6 })).toMatch(/Rating/);
    expect(firstError(bookSchema, { title: 'A', price: 1, stock: 1.5 })).toMatch(/Stock/);
  });

  it('Link ảnh "javascript:" -> bị chặn (chống XSS)', () => {
    expect(firstError(bookSchema, { title: 'A', price: 1, image: 'javascript:alert(1)' })).toMatch(/http/);
    expect(bookSchema.parse({ title: 'A', price: 1, image: 'https://x.vn/a.jpg' }).image).toBe('https://x.vn/a.jpg');
  });

  it('Danh sách id: phải đúng định dạng UUID, tối đa 200', () => {
    expect(bookIdsSchema.safeParse({ ids: ["1' OR '1'='1"] }).success).toBe(false);
    expect(bookIdsSchema.safeParse({ ids: [] }).success).toBe(false);
    const ok = bookIdsSchema.parse({ ids: ['019DF0DF-1210-7197-AAF8-DEDA0BC1D161'] });
    expect(ok.ids[0]).toBe('019df0df-1210-7197-aaf8-deda0bc1d161');
  });

  it('Tham số phân trang giống bản Java: page >= 0, size trong [1, 100], sort lạ -> popular', () => {
    expect(bookListQuerySchema.parse({ page: '-5', size: '500', sort: 'xyz' })).toEqual({
      q: undefined,
      category: undefined,
      sort: 'popular',
      page: 0,
      size: 100,
    });
    expect(bookListQuerySchema.parse({})).toMatchObject({ page: 0, size: 12, sort: 'popular' });
    expect(bookListQuerySchema.parse({ size: 'abc' }).size).toBe(12);
  });

  it('Export: format bắt buộc, ids tách bằng dấu phẩy', () => {
    expect(exportQuerySchema.safeParse({}).success).toBe(false);
    const q = exportQuerySchema.parse({ format: 'json', ids: '019df0df-1210-7197-aaf8-deda0bc1d161, ' });
    expect(q.ids).toEqual(['019df0df-1210-7197-aaf8-deda0bc1d161']);
  });

  it('Escape ký tự đặc biệt của LIKE', () => {
    expect(escapeLike('50%_off\\')).toBe('50\\%\\_off\\\\');
  });
});
