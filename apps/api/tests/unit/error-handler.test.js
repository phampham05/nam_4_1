import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { AppError } from '../../src/common/errors/app-error.js';
import { mapError } from '../../src/middlewares/error-handler.js';
describe('mapError - xử lý lỗi tập trung (unit)', () => {
    it('AppError -> giữ đúng mã lỗi của bản Java', () => {
        const r = mapError(new AppError('BOOK_NOT_FOUND'));
        expect(r.status).toBe(404);
        expect(r.body).toEqual({ code: 1012, message: 'Book not found' });
    });
    it('Lỗi validation dùng tên mã lỗi -> thay tham số {min}', () => {
        const schema = z.object({ password: z.string().min(6, 'INVALID_PASSWORD:min=6') });
        const result = schema.safeParse({ password: '123' });
        expect(result.success).toBe(false);
        const r = mapError(result.error);
        expect(r.status).toBe(400);
        expect(r.body).toEqual({ code: 1004, message: 'Password must be at least 6 characters' });
    });
    it('Lỗi validation thường -> INVALID_KEY (1001)', () => {
        const result = z.object({ age: z.number() }).safeParse({ age: 'abc' });
        const r = mapError(result.error);
        expect(r.status).toBe(400);
        expect(r.body.code).toBe(1001);
    });
    it('JSON sai cú pháp -> INVALID_REQUEST_BODY (1010)', () => {
        const r = mapError({ type: 'entity.parse.failed' });
        expect(r.body.code).toBe(1010);
    });
    it('Lỗi MySQL -> DATABASE_ERROR, KHÔNG lộ câu SQL', () => {
        const r = mapError({ sqlMessage: 'Table secret_table ...', sql: 'SELECT * FROM secret_table' });
        expect(r.status).toBe(500);
        expect(r.body).toEqual({ code: 1009, message: 'Database error' });
        expect(JSON.stringify(r.body)).not.toContain('secret');
    });
    it('Lỗi lạ -> 9999, không lộ nội dung lỗi', () => {
        const r = mapError(new Error('password=123'));
        expect(r.status).toBe(500);
        expect(r.body).toEqual({ code: 9999, message: 'Uncategorized error' });
    });
});
