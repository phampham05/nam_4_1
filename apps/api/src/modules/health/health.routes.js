import { Router } from 'express';
import { ok } from '../../common/api-response.js';
import { pool } from '../../config/database.js';

export const healthRouter = Router();

healthRouter.get('/', async (req, res) => {
  const [rows] = await pool.query('SELECT COUNT(*) AS total FROM book');

  res.json(
    ok({
      status: 'UP',
      database: 'UP',
      bookCount: Number(rows[0]?.total ?? 0),
      time: new Date().toISOString(),
    }),
  );
});

/** Mô tả OpenAPI cho Swagger */
export const healthDocs = {
  '/health': {
    get: {
      tags: ['Health'],
      summary: 'Kiểm tra API đang chạy và kết nối được database',
      responses: {
        200: { description: 'API và database hoạt động bình thường' },
        500: { description: 'Không kết nối được database' },
      },
    },
  },
};
