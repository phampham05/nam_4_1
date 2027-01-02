import { z } from 'zod';
import { VN_PHONE_PATTERN } from '../orders/order.schemas.js';

const optionalText = (max, message) =>
  z
    .string()
    .trim()
    .max(max, message)
    .nullish()
    .transform((v) => (v ? v : null));

/** Cài đặt cửa hàng */
export const settingsSchema = z.object({
  storeName: z
    .string({ message: 'Store name must not be blank' })
    .trim()
    .min(1, 'Store name must not be blank')
    .max(100, 'Store name must not exceed 100 characters'),
  officeAddress: optionalText(255, 'Address must not exceed 255 characters'),
  supportPhone: optionalText(20, 'Invalid Vietnamese phone number').refine((v) => v === null || VN_PHONE_PATTERN.test(v), {
    message: 'Invalid Vietnamese phone number',
  }),
  newReview: z.boolean({ message: 'newReview must be true or false' }),
  periodicEmail: z.boolean({ message: 'periodicEmail must be true or false' }),
  stockAlert: z.boolean({ message: 'stockAlert must be true or false' }),
  // tỉ giá demo cho thanh toán MetaMask (1 ETH = ? VND). Không gửi -> giữ giá trị cũ.
  ethVndRate: z.coerce
    .number({ message: 'ethVndRate must be a number' })
    .int('ethVndRate must be an integer')
    .min(1000, 'ethVndRate must be at least 1,000')
    .max(1_000_000_000_000, 'ethVndRate must not exceed 1,000,000,000,000')
    .optional(),
});
