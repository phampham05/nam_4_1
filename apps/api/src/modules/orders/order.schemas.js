import { z } from 'zod';
import { UUID_PATTERN } from '../books/book.schemas.js';
import { NEW_ORDER_PAYMENT_METHODS, OrderStatus, PaymentMethod, PaymentStatus } from './order.rules.js';

export const orderIdSchema = z.string().trim().toLowerCase().regex(UUID_PATTERN, 'ORDER_NOT_FOUND');

/** Số điện thoại Việt Nam: 0xxxxxxxxx hoặc +84xxxxxxxxx (giống OrderValidator.java) */
export const VN_PHONE_PATTERN = /^(0|\+84)[0-9]{9}$/;

const upper = (value) => (typeof value === 'string' ? value.trim().toUpperCase() : value);

/** Dữ liệu đặt hàng (giống OrderRequest.java). Sản phẩm lấy từ giỏ hàng, KHÔNG nhận giá từ client. */
export const createOrderSchema = z.object({
  phone: z
    .string({ message: 'Phone must not be blank' })
    .trim()
    .min(1, 'Phone must not be blank')
    .regex(VN_PHONE_PATTERN, 'Invalid Vietnamese phone number'),
  address: z
    .string({ message: 'Address must not be blank' })
    .trim()
    .min(1, 'Address must not be blank')
    .max(255, 'Address must not exceed 255 characters'),
  latitude: z.coerce.number().min(-90).max(90).nullish(),
  longitude: z.coerce.number().min(-180).max(180).nullish(),
  // Bỏ trống -> COD (giống bản Java). ONLINE (thanh toán giả) không còn được nhận.
  paymentMethod: z.preprocess(
    (v) => (v === undefined || v === null || v === '' ? PaymentMethod.COD : upper(v)),
    z.enum(NEW_ORDER_PAYMENT_METHODS, { message: 'INVALID_PAYMENT_METHOD' }),
  ),
});

export const updateStatusSchema = z.object({
  status: z.preprocess(upper, z.enum(Object.values(OrderStatus), { message: 'INVALID_ORDER_STATUS' })),
});

const clamp = (value, min, max) => Math.min(Math.max(value, min), max);
const optionalEnum = (values) => z.preprocess(upper, z.enum(values).optional()).catch(undefined);

/** Bộ lọc danh sách đơn của admin (giá trị sai -> bỏ qua thay vì báo lỗi) */
export const adminOrderQuerySchema = z.object({
  q: z.string().trim().max(100).optional().catch(undefined),
  status: optionalEnum(Object.values(OrderStatus)),
  paymentStatus: optionalEnum(Object.values(PaymentStatus)),
  paymentMethod: optionalEnum(Object.values(PaymentMethod)),
  page: z.coerce.number().int().catch(0).transform((n) => Math.max(n, 0)),
  size: z.coerce.number().int().catch(10).transform((n) => clamp(n, 1, 100)),
});
