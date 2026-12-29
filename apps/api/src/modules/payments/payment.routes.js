import { Router } from 'express';
import { ok } from '../../common/api-response.js';
import { Permission } from '../../common/permissions.js';
import { isTest } from '../../config/env.js';
import { authenticate, authorize } from '../../middlewares/auth.js';
import { createRateLimiter } from '../../middlewares/rate-limit.js';
import { bankTxnQuerySchema, sepayWebhookSchema } from './payment.schemas.js';
import * as paymentService from './payment.service.js';

/**
 * Thanh toán (Giai đoạn 7B).
 * - POST /payments/sepay/webhook : SePay gọi khi tài khoản nhận tiền (KHÔNG dùng JWT, xác thực bằng chữ ký).
 *   SePay chỉ coi là thành công khi nhận HTTP 200 + body ĐÚNG {"success": true} -> route này trả lời theo
 *   định dạng của SePay, không theo { code, result } như các API khác.
 * - GET /payments/admin/bank-transactions : admin xem / đối chiếu giao dịch (quyền ORDER_MANAGE).
 */
export const paymentRouter = Router();

const webhookLimiter = createRateLimiter({ windowMs: 60 * 1000, limit: isTest ? 10_000 : 120 });

paymentRouter.post('/sepay/webhook', webhookLimiter, async (req, res) => {
  const check = paymentService.verifyWebhookRequest(req);
  if (!check.ok) {
    const notConfigured = check.reason === 'NOT_CONFIGURED';
    return res
      .status(notConfigured ? 503 : 401)
      .json({ success: false, message: notConfigured ? 'Webhook is not configured' : 'Unauthorized' });
  }

  const parsed = sepayWebhookSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ success: false, message: 'Invalid payload' });

  const outcome = await paymentService.handleSepayTransaction(parsed.data, req.body);
  // Đã ghi nhận (kể cả giao dịch không khớp đơn / gửi trùng) -> báo thành công để SePay không gửi lại
  res.setHeader('X-Bank-Txn-Result', outcome.duplicate ? 'DUPLICATE' : outcome.result);
  return res.status(200).json({ success: true });
});

paymentRouter.get('/admin/bank-transactions', authenticate, authorize(Permission.ORDER_MANAGE), async (req, res) => {
  res.json(ok(await paymentService.listBankTransactions(bankTxnQuerySchema.parse(req.query))));
});
