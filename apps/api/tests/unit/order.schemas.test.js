import { describe, expect, it } from 'vitest';
import { addToCartSchema, updateCartSchema } from '../../src/modules/cart/cart.schemas.js';
import { mapError } from '../../src/middlewares/error-handler.js';
import { adminOrderQuerySchema, createOrderSchema, updateStatusSchema } from '../../src/modules/orders/order.schemas.js';

const errorOf = (schema, input) => {
  const result = schema.safeParse(input);
  expect(result.success).toBe(false);
  return mapError(result.error).body;
};

describe('Validation giỏ hàng + đơn hàng (unit)', () => {
  it('Thêm vào giỏ: mặc định số lượng 1; số lượng <= 0 -> mã lỗi 1019 như bản Java', () => {
    expect(addToCartSchema.parse({ bookId: '019DF0DF-1210-7197-AAF8-DEDA0BC1D161' })).toEqual({
      bookId: '019df0df-1210-7197-aaf8-deda0bc1d161',
      quantity: 1,
    });
    expect(errorOf(updateCartSchema, { quantity: 0 }).code).toBe(1019);
    expect(errorOf(updateCartSchema, { quantity: 1.5 }).code).toBe(1019);
    expect(errorOf(addToCartSchema, { quantity: 1 }).code).toBe(1020); // thiếu bookId
  });

  it('Đặt hàng: KHÔNG nhận giá / tổng tiền / trạng thái từ client (chống sửa giá)', () => {
    const order = createOrderSchema.parse({
      phone: '0912345678',
      address: ' 123 Nguyễn Trãi ',
      totalPrice: 1,
      status: 'COMPLETED',
      paymentStatus: 'PAID',
      items: [{ price: 0 }],
    });
    expect(order).toEqual({ phone: '0912345678', address: '123 Nguyễn Trãi', paymentMethod: 'COD' });
  });

  it('Đặt hàng: số điện thoại Việt Nam, địa chỉ bắt buộc, phương thức chỉ COD / BANK_TRANSFER', () => {
    expect(createOrderSchema.parse({ phone: '+84912345678', address: 'A', paymentMethod: 'bank_transfer' }).paymentMethod).toBe(
      'BANK_TRANSFER',
    );
    expect(errorOf(createOrderSchema, { phone: '12345', address: 'A' }).message).toBe('Invalid Vietnamese phone number');
    expect(errorOf(createOrderSchema, { phone: '0912345678', address: '   ' }).message).toBe('Address must not be blank');
    expect(errorOf(createOrderSchema, { phone: '0912345678', address: 'x'.repeat(256) }).message).toBe(
      'Address must not exceed 255 characters',
    );
    // ONLINE = trang thanh toán giả của bản Java -> không nhận nữa
    expect(errorOf(createOrderSchema, { phone: '0912345678', address: 'A', paymentMethod: 'ONLINE' }).code).toBe(1016);
  });

  it('Đổi trạng thái: sai tên trạng thái -> 1029', () => {
    expect(updateStatusSchema.parse({ status: 'shipping' }).status).toBe('SHIPPING');
    expect(errorOf(updateStatusSchema, { status: 'DONE' }).code).toBe(1029);
  });

  it('Bộ lọc admin: giá trị sai bị bỏ qua, size tối đa 100', () => {
    expect(adminOrderQuerySchema.parse({ status: 'hack', size: '1000', page: '-1' })).toEqual({
      q: undefined,
      status: undefined,
      paymentStatus: undefined,
      paymentMethod: undefined,
      page: 0,
      size: 100,
    });
  });
});
