import { describe, expect, it } from 'vitest';
import { extractOrderCode, extractTotal, normalizeOcrText, parseInvoiceText } from '../../src/features/verify/invoiceOcr.js';

// Chữ mẫu giống kết quả Tesseract đọc từ ảnh chụp hóa đơn PDF của PP Bookstore
const SAMPLE = `PP Bookstore            HÓA ĐƠN BÁN HÀNG
Hà Nội                    Mã đơn: DH-B9688D6A
Ngày đặt: 22/12/2026 11:30
Sách          SL   Đơn giá     Thành tiền
Dế Mèn Phiêu Lưu Ký   2   76.000 đ   152.000 đ
Tổng số lượng: 2
TỔNG CỘNG:            796.000 đ
Cảm ơn quý khách đã mua sách tại cửa hàng!`;

describe('Đọc mã đơn + tổng tiền từ chữ OCR', () => {
  it('Bỏ dấu tiếng Việt, viết hoa', () => {
    expect(normalizeOcrText('Tổng cộng: 796.000 đ')).toBe('TONG CONG: 796.000 D');
  });

  it('Hóa đơn chuẩn: lấy đúng mã đơn và tổng tiền ở dòng TỔNG CỘNG (không lấy thành tiền từng dòng)', () => {
    expect(parseInvoiceText(SAMPLE)).toEqual({ orderCode: 'DH-B9688D6A', total: 796000 });
  });

  it('Mã đơn: chịu được lỗi OCR hay gặp (thiếu gạch, chữ thường, O thay 0, I thay 1)', () => {
    expect(extractOrderCode('Ma don: dh b9688d6a')).toBe('DH-B9688D6A');
    expect(extractOrderCode('Mã đơn: DH-B96880OA')).toBe('DH-B968800A');
    expect(extractOrderCode('DH–1A2B3C4I')).toBe('DH-1A2B3C41');
    expect(extractOrderCode('Không có mã DH-123')).toBeNull();
  });

  it('Tổng tiền: nhiều kiểu viết số; số nằm ở dòng dưới; không có nhãn thì lấy số tiền lớn nhất', () => {
    expect(extractTotal('TONG CONG: 1,250,000 VND')).toBe(1250000);
    expect(extractTotal('TỔNG CỘNG:\n  796 000 đ')).toBe(796000);
    expect(extractTotal('T0NG C0NG 64000d')).toBe(64000);
    expect(extractTotal('Sách A 76.000 đ\nSách B 120.000 đ')).toBe(120000);
    expect(extractTotal('không có số tiền')).toBeNull();
  });
});
