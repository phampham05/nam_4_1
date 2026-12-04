import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { closeDatabase } from '../../src/config/database.js';
/**
 * Integration test: Express thật + MySQL thật (container np-mysql).
 * Yêu cầu chạy `npm run db:up` ở thư mục gốc web-project trước.
 */
describe('Giai đoạn 1A - Health & xử lý lỗi (integration)', () => {
    const app = createApp();
    afterAll(async () => {
        await closeDatabase();
    });
    it('GET /health -> kết nối DB thành công, đọc được dữ liệu sách gốc (>= 19)', async () => {
        const res = await request(app).get('/health').expect(200);
        expect(res.body.code).toBe(1000);
        expect(res.body.result.database).toBe('UP');
        expect(res.body.result.bookCount).toBeGreaterThanOrEqual(19);
    });
    it('Route không tồn tại -> 404 với định dạng lỗi chuẩn', async () => {
        const res = await request(app).get('/khong-ton-tai').expect(404);
        expect(res.body).toEqual({ code: 1404, message: 'Resource not found' });
    });
    it('Gửi JSON sai cú pháp -> 400, code 1010', async () => {
        const res = await request(app)
            .post('/health')
            .set('Content-Type', 'application/json')
            .send('{"sai cú pháp"');
        expect(res.status).toBe(400);
        expect(res.body.code).toBe(1010);
    });
    it('Có header bảo mật, không lộ "X-Powered-By: Express"', async () => {
        const res = await request(app).get('/health');
        expect(res.headers['x-content-type-options']).toBe('nosniff');
        expect(res.headers['x-powered-by']).toBeUndefined();
    });
    it('Swagger UI hoạt động', async () => {
        const res = await request(app).get('/api/docs/').expect(200);
        expect(res.text).toContain('swagger');
    });
});
