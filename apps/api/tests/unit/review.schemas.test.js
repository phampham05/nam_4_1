import { describe, expect, it } from 'vitest';
import { mapError } from '../../src/middlewares/error-handler.js';
import { adminReplySchema, reviewBodySchema, reviewStatusSchema } from '../../src/modules/reviews/review.schemas.js';
import { maskEmail, toPublicReview } from '../../src/modules/reviews/review.service.js';
import { settingsSchema } from '../../src/modules/settings/settings.schemas.js';

const errorOf = (schema, input) => {
  const result = schema.safeParse(input);
  expect(result.success).toBe(false);
  return mapError(result.error).body;
};

describe('Đánh giá + cài đặt (unit)', () => {
  it('Đánh giá: 1-5 sao, nội dung bắt buộc; KHÔNG nhận status / verifiedPurchase từ client', () => {
    expect(reviewBodySchema.parse({ rating: '5', content: ' Hay ', status: 'APPROVED', verifiedPurchase: true })).toEqual({
      rating: 5,
      content: 'Hay',
    });
    expect(errorOf(reviewBodySchema, { rating: 6, content: 'a' }).message).toBe('Rating must be from 1 to 5');
    expect(errorOf(reviewBodySchema, { rating: 0, content: 'a' }).message).toBe('Rating must be from 1 to 5');
    expect(errorOf(reviewBodySchema, { rating: 5, content: '   ' }).message).toBe('Review content must not be blank');
  });

  it('Admin chỉ chuyển Hiện / Ẩn; không nhận phản hồi rỗng', () => {
    expect(reviewStatusSchema.parse({ status: 'rejected' }).status).toBe('REJECTED');
    expect(errorOf(reviewStatusSchema, { status: 'PENDING' }).code).toBe(1032);
    expect(adminReplySchema.safeParse({ reply: '   ' }).success).toBe(false);
  });

  it('Hiển thị công khai: che email, không lộ user id', () => {
    expect(maskEmail('nguyenvana@gmail.com')).toBe('ng***@gmail.com');
    const view = toPublicReview(
      { id: 'r1', user_id: 'u1', user_email: 'nguyenvana@gmail.com', user_name: null, rating: 5, content: 'x', verified_purchase: Buffer.from([1]) },
      'u1',
    );
    expect(view).toMatchObject({ reviewerName: 'ng***@gmail.com', verifiedPurchase: true, mine: true });
    expect(view).not.toHaveProperty('userId');
    expect(JSON.stringify(view)).not.toContain('nguyenvana@');
  });

  it('Cài đặt: tên cửa hàng bắt buộc, hotline phải là SĐT Việt Nam, bỏ trống = null', () => {
    const ok = settingsSchema.parse({ storeName: ' PP ', officeAddress: '', supportPhone: '', newReview: true, periodicEmail: false, stockAlert: true });
    expect(ok).toEqual({ storeName: 'PP', officeAddress: null, supportPhone: null, newReview: true, periodicEmail: false, stockAlert: true });
    expect(errorOf(settingsSchema, { storeName: 'A', supportPhone: '123', newReview: true, periodicEmail: true, stockAlert: true }).message).toBe(
      'Invalid Vietnamese phone number',
    );
    expect(errorOf(settingsSchema, { storeName: '', newReview: true, periodicEmail: true, stockAlert: true }).message).toBe(
      'Store name must not be blank',
    );
  });
});
