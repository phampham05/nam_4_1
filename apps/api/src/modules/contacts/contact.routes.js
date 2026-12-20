import { Router } from 'express';
import { z } from 'zod';
import { ok } from '../../common/api-response.js';
import { Permission } from '../../common/permissions.js';
import { pool } from '../../config/database.js';
import { isTest } from '../../config/env.js';
import { authenticate, authorize } from '../../middlewares/auth.js';
import { createRateLimiter } from '../../middlewares/rate-limit.js';
import { validateBody } from '../../middlewares/validate.js';
import { contactSchema } from './contact.schemas.js';

export const contactRouter = Router();

/** Chống spam: tối đa 3 tin / 15 phút / IP */
const limiter = createRateLimiter({ windowMs: 15 * 60 * 1000, limit: isTest ? 10_000 : 3 });

// Khách không cần đăng nhập. Mọi giá trị đi qua tham số "?" -> chống SQL injection
contactRouter.post('/', validateBody(contactSchema), limiter, async (req, res) => {
  const { fullName, email, phone, content, website } = req.body;
  // "website" là ô ẩn: người thật không thấy, bot điền vào -> bỏ qua, không lưu
  if (!website) {
    await pool.query('INSERT INTO contact_message (full_name, email, phone, content) VALUES (?, ?, ?, ?)', [fullName, email, phone, content]);
  }
  res.json(ok(null, 'Sent'));
});

const canManage = [authenticate, authorize(Permission.CONTACT_MANAGE)];

contactRouter.get('/', canManage, async (req, res) => {
  const [rows] = await pool.query(
    `SELECT id, full_name AS fullName, email, phone, content, status, created_at AS createdAt
     FROM contact_message ORDER BY (status = 'NEW') DESC, id DESC LIMIT 100`,
  );
  res.json(ok(rows));
});

contactRouter.patch('/:id/done', canManage, async (req, res) => {
  const id = z.coerce.number().int().positive().parse(req.params.id);
  await pool.query("UPDATE contact_message SET status = 'DONE' WHERE id = ?", [id]);
  res.json(ok(null));
});
