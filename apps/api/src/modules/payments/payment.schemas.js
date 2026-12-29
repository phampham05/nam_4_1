import { z } from 'zod';
import { BankTxnResult } from './payment.rules.js';

const text = (max) =>
  z
    .union([z.string(), z.null()])
    .optional()
    .transform((v) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null));

/**
 * Dữ liệu SePay gửi tới webhook (JSON). Chỉ giữ các trường cần dùng; trường lạ bị bỏ (zod strip).
 * id = id giao dịch của SePay, không đổi khi gửi lại -> dùng để chống xử lý trùng.
 */
export const sepayWebhookSchema = z.object({
  id: z.union([z.number().int().nonnegative(), z.string().regex(/^\d{1,20}$/)]).transform(String),
  gateway: text(100),
  transactionDate: text(32),
  accountNumber: text(32),
  code: text(64),
  content: text(500),
  transferType: z.enum(['in', 'out']),
  transferAmount: z.coerce.number().int().nonnegative().max(10_000_000_000),
  referenceCode: text(100),
});

const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

/** Bộ lọc danh sách giao dịch ngân hàng của admin (giá trị sai -> bỏ qua) */
export const bankTxnQuerySchema = z.object({
  result: z
    .preprocess((v) => (typeof v === 'string' ? v.trim().toUpperCase() : v), z.enum(Object.values(BankTxnResult)).optional())
    .catch(undefined),
  q: z.string().trim().max(100).optional().catch(undefined),
  page: z.coerce.number().int().catch(0).transform((n) => Math.max(n, 0)),
  size: z.coerce.number().int().catch(20).transform((n) => clamp(n, 1, 100)),
});
