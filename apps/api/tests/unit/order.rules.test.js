import { describe, expect, it } from 'vitest';
import {
  buildOrderCode,
  buildVietQrUrl,
  canCancel,
  cancelledPaymentStatus,
  initialStatuses,
  isTransitionAllowed,
  nextStatuses,
} from '../../src/modules/orders/order.rules.js';

describe('Quy tắc đơn hàng (unit) - giống OrdersService.java', () => {
  it('Trạng thái ban đầu: COD chờ xử lý / chuyển khoản chờ thanh toán', () => {
    expect(initialStatuses('COD')).toEqual({ status: 'PENDING', paymentStatus: 'UNPAID' });
    expect(initialStatuses('BANK_TRANSFER')).toEqual({ status: 'PENDING_PAYMENT', paymentStatus: 'PENDING' });
  });

  it('Chỉ được chuyển trạng thái từng bước, không nhảy cóc, không quay lui', () => {
    expect(isTransitionAllowed('PENDING', 'CONFIRMED')).toBe(true);
    expect(isTransitionAllowed('PENDING_PAYMENT', 'CONFIRMED')).toBe(true);
    expect(isTransitionAllowed('CONFIRMED', 'SHIPPING')).toBe(true);
    expect(isTransitionAllowed('SHIPPING', 'COMPLETED')).toBe(true);

    expect(isTransitionAllowed('PENDING', 'COMPLETED')).toBe(false); // nhảy cóc
    expect(isTransitionAllowed('PENDING', 'SHIPPING')).toBe(false);
    expect(isTransitionAllowed('SHIPPING', 'CONFIRMED')).toBe(false); // quay lui
    expect(isTransitionAllowed('SHIPPING', 'CANCELLED')).toBe(false); // đang giao không hủy được
    expect(isTransitionAllowed('COMPLETED', 'CANCELLED')).toBe(false);
    expect(isTransitionAllowed('CANCELLED', 'PENDING')).toBe(false);
    expect(isTransitionAllowed('KHONG_CO', 'PENDING')).toBe(false);
  });

  it('nextStatuses trả về đúng các nút admin được bấm', () => {
    expect(nextStatuses('CONFIRMED')).toEqual(['SHIPPING', 'CANCELLED']);
    expect(nextStatuses('COMPLETED')).toEqual([]);
  });

  it('Khách chỉ tự hủy được khi đơn chưa giao', () => {
    expect(canCancel('PENDING')).toBe(true);
    expect(canCancel('PENDING_PAYMENT')).toBe(true);
    expect(canCancel('CONFIRMED')).toBe(true);
    expect(canCancel('SHIPPING')).toBe(false);
    expect(canCancel('COMPLETED')).toBe(false);
    expect(canCancel('CANCELLED')).toBe(false);
  });

  it('Hủy đơn: đã trả tiền -> hoàn tiền; chuyển khoản chưa trả -> thất bại; COD -> chưa thanh toán', () => {
    expect(cancelledPaymentStatus('PAID', 'BANK_TRANSFER')).toBe('REFUNDED');
    expect(cancelledPaymentStatus('PENDING', 'BANK_TRANSFER')).toBe('FAILED');
    expect(cancelledPaymentStatus('UNPAID', 'COD')).toBe('UNPAID');
  });

  it('Mã đơn DH- + 8 ký tự đầu của id (giống bản Java)', () => {
    expect(buildOrderCode('15513c74-61bc-483c-8758-d3455d0fe127')).toBe('DH-15513C74');
  });

  it('Link VietQR: đúng ngân hàng, số tiền làm tròn, nội dung = mã đơn, tên được mã hóa URL', () => {
    const url = new URL(
      buildVietQrUrl({ bankId: '970436', accountNumber: '0123456789', accountName: 'PP BOOKSTORE' }, 76000.4, 'DH-15513C74'),
    );
    expect(url.origin).toBe('https://img.vietqr.io');
    expect(url.pathname).toBe('/image/970436-0123456789-compact2.png');
    expect(url.searchParams.get('amount')).toBe('76000');
    expect(url.searchParams.get('addInfo')).toBe('DH-15513C74');
    expect(url.searchParams.get('accountName')).toBe('PP BOOKSTORE');
  });
});
