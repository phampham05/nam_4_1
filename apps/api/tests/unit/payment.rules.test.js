import { describe, expect, it } from 'vitest';
import { bankTxnQuerySchema, sepayWebhookSchema } from '../../src/modules/payments/payment.schemas.js';
import { extractOrderCodes, parseSepayDate, sameAmount } from '../../src/modules/payments/payment.rules.js';

describe('Giai đoạn 7B - đối chiếu giao dịch SePay (unit)', () => {
  it('Tách mã đơn trong nội dung chuyển khoản: có / không dấu "-", chữ thường, nằm giữa câu', () => {
    expect(extractOrderCodes({ content: 'DH-B9688D6A thanh toan' })).toEqual(['DH-B9688D6A']);
    expect(extractOrderCodes({ content: 'NGUYEN VAN A chuyen tien DHB9688D6A' })).toEqual(['DH-B9688D6A']);
    expect(extractOrderCodes({ content: 'MBVCB.3278907687.dhb9688d6a.CT tu 0123' })).toEqual(['DH-B9688D6A']);
    // Trường code SePay tự tách + nội dung cùng 1 mã -> vẫn là 1 mã
    expect(extractOrderCodes({ code: 'DHB9688D6A', content: 'DHB9688D6A mua sach' })).toEqual(['DH-B9688D6A']);
  });

  it('Không nhận nhầm: thiếu / thừa ký tự hex, dính vào chữ khác, nhiều mã khác nhau', () => {
    expect(extractOrderCodes({ content: 'chuyen tien mua sach' })).toEqual([]);
    expect(extractOrderCodes({ content: 'DHB9688D6' })).toEqual([]); // 7 ký tự
    expect(extractOrderCodes({ content: 'DHB9688D6A1' })).toEqual([]); // 9 ký tự hex
    expect(extractOrderCodes({ content: 'ADHB9688D6A' })).toEqual([]); // dính chữ phía trước
    expect(extractOrderCodes({ content: 'DHB9688D6A DH1234ABCD' })).toEqual(['DH-B9688D6A', 'DH-1234ABCD']);
    expect(extractOrderCodes({ code: null, content: null })).toEqual([]);
  });

  it('So số tiền DECIMAL của đơn với số nguyên VND của SePay; ngày giờ đúng định dạng', () => {
    expect(sameAmount('231000.00', 231000)).toBe(true);
    expect(sameAmount('231000.00', 230999)).toBe(false);
    expect(sameAmount('231000.00', 232000)).toBe(false);
    expect(parseSepayDate('2026-12-29 14:02:37')).toBe('2026-12-29 14:02:37');
    expect(parseSepayDate('29/12/2026')).toBeNull();
  });

  it('Kiểm tra dữ liệu webhook: id số -> chuỗi, cắt nội dung quá dài, sai loại giao dịch -> lỗi', () => {
    const data = sepayWebhookSchema.parse({ id: 92704, transferType: 'in', transferAmount: 231000, content: 'x'.repeat(600), code: null });
    expect(data).toMatchObject({ id: '92704', code: null, transferAmount: 231000 });
    expect(data.content).toHaveLength(500);
    expect(sepayWebhookSchema.safeParse({ id: 1, transferType: 'refund', transferAmount: 1 }).success).toBe(false);
    expect(sepayWebhookSchema.safeParse({ id: -1, transferType: 'in', transferAmount: 1 }).success).toBe(false);
    expect(bankTxnQuerySchema.parse({ result: 'matched', size: '500' })).toMatchObject({ result: 'MATCHED', size: 100, page: 0 });
    expect(bankTxnQuerySchema.parse({ result: 'abc' }).result).toBeUndefined();
  });
});
