import { Router } from 'express';
import { ok } from '../../common/api-response.js';
import { isTest } from '../../config/env.js';
import { createRateLimiter } from '../../middlewares/rate-limit.js';
import { validateBody } from '../../middlewares/validate.js';
import { orderCodeSchema, verifyInvoiceSchema } from './invoice.schemas.js';
import * as invoiceService from './invoice.service.js';

/**
 * Xác thực hóa đơn CÔNG KHAI - không cần đăng nhập (trang /verify của web).
 * - Không trả thông tin cá nhân của khách.
 * - Giới hạn 60 request/phút/IP để chống dò mã đơn hàng loạt.
 */
export const invoiceRouter = Router();

invoiceRouter.use(createRateLimiter({ windowMs: 60 * 1000, limit: isTest ? 10_000 : 60 }));
invoiceRouter.use((req, res, next) => {
  res.setHeader('Cache-Control', 'no-store'); // trạng thái có thể đổi (thu hồi) -> không lưu cache
  next();
});

invoiceRouter.get('/verify/:code', async (req, res) => {
  res.json(ok(await invoiceService.lookupPublic(orderCodeSchema.parse(req.params.code))));
});

invoiceRouter.post('/verify', validateBody(verifyInvoiceSchema), async (req, res) => {
  res.json(ok(await invoiceService.verifyPublic(req.body)));
});
