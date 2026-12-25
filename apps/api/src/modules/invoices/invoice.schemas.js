import { z } from 'zod';

/** Mã đơn dạng DH-1A2B3C4D (chữ thường cũng được, tự đổi sang chữ hoa) */
export const orderCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^DH-[0-9A-F]{8}$/, 'Order code must look like DH-1A2B3C4D');

/** Xác thực file: trình duyệt gửi mã băm SHA-256 (64 ký tự hex), KHÔNG gửi file */
export const verifyInvoiceSchema = z.object({
  orderCode: orderCodeSchema.optional().or(z.literal('').transform(() => undefined)),
  pdfSha256: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[0-9a-f]{64}$/, 'pdfSha256 must be a SHA-256 hash (64 hex characters)'),
});

/** Lý do thu hồi: ghi CÔNG KHAI lên blockchain, tối đa 200 byte (giới hạn của contract) */
export const revokeInvoiceSchema = z.object({
  reason: z
    .string({ message: 'Reason is required' })
    .trim()
    .min(3, 'Reason must be at least 3 characters')
    .refine((value) => Buffer.byteLength(value, 'utf8') <= 200, 'Reason is too long (max 200 bytes, about 60-200 characters)'),
});
