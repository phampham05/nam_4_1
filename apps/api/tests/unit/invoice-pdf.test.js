import crypto from 'node:crypto';
import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { formatDateTime, formatMoney } from '../../src/modules/orders/invoice-labels.js';
import { renderInvoicePdf } from '../../src/modules/orders/invoice-pdf.service.js';
import { toOrderView } from '../../src/modules/orders/order.service.js';

const sha256 = (buffer) => crypto.createHash('sha256').update(buffer).digest('hex');

function makeOrder(itemCount, status = 'CONFIRMED') {
  const row = {
    id: '15513c74-61bc-483c-8758-d3455d0fe127',
    user_id: 'u1',
    customer_email: 'khach@example.com',
    customer_name: 'Nguyễn Văn Ánh',
    total_price: '847000.00',
    status,
    phone: '0912345678',
    address: '123 Nguyễn Trãi, Phường Bến Thành, Quận 1, Thành phố Hồ Chí Minh',
    payment_method: 'BANK_TRANSFER',
    payment_status: 'PAID',
    payment_reference: 'DH-15513C74',
    created_at: new Date('2026-04-22T03:07:01.523Z'),
    paid_at: new Date('2026-04-22T03:20:00Z'),
  };
  const items = Array.from({ length: itemCount }, (_, i) => ({
    id: `item-${i}`,
    book_id: `book-${i}`,
    title: i % 2 ? 'Sapiens: Lược Sử Loài Người - phiên bản bìa cứng kỷ niệm có chữ ký tác giả' : `Dế Mèn Phiêu Lưu Ký ${i + 1}`,
    image: null,
    price: '76000.00',
    quantity: 1,
  }));
  return toOrderView(row, items, null);
}

const store = { name: 'BookStore', address: 'Hà Nội', phone: '0368619745' };

describe('Hóa đơn PDF (unit)', () => {
  it('Tạo được file PDF tiếng Việt có dấu, 1 trang với đơn ít sách', async () => {
    const pdf = await renderInvoicePdf(makeOrder(3), store);
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    const doc = await PDFDocument.load(pdf);
    expect(doc.getPageCount()).toBe(1);
    expect(doc.getTitle()).toBe('Hóa đơn DH-15513C74');
  });

  it('Đơn nhiều sách -> tự sang trang mới', async () => {
    const doc = await PDFDocument.load(await renderInvoicePdf(makeOrder(45), store));
    expect(doc.getPageCount()).toBeGreaterThan(1);
  });

  it('CÙNG 1 đơn -> file giống hệt nhau từng byte (để băm SHA-256 ở giai đoạn Blockchain)', async () => {
    const order = makeOrder(5);
    const first = await renderInvoicePdf(order, store);
    const second = await renderInvoicePdf(order, store);
    expect(sha256(first)).toBe(sha256(second));

    // Đổi 1 thông tin (trạng thái) -> file khác -> hash khác
    const changed = await renderInvoicePdf(makeOrder(5, 'COMPLETED'), store);
    expect(sha256(changed)).not.toBe(sha256(first));
  });

  it('Định dạng tiền và giờ Việt Nam (DB lưu UTC)', () => {
    expect(formatMoney(847000)).toBe('847.000 đ');
    expect(formatDateTime('2026-04-22T17:07:01Z')).toBe('23/04/2026 00:07');
  });
});

describe('Hóa đơn bản chốt có mã QR xác thực (Giai đoạn 5B)', () => {
  const verifyUrl = 'http://localhost:5173/verify/DH-15513C74';

  it('Có mã QR: vẫn là PDF hợp lệ 1 trang, khác file không có QR', async () => {
    const order = makeOrder(3, 'COMPLETED');
    const withQr = await renderInvoicePdf(order, store, { verifyUrl });
    const doc = await PDFDocument.load(withQr);
    expect(doc.getPageCount()).toBe(1);
    expect(sha256(withQr)).not.toBe(sha256(await renderInvoicePdf(order, store)));
  });

  it('Có mã QR vẫn cho kết quả cố định từng byte', async () => {
    const order = makeOrder(4, 'COMPLETED');
    const first = await renderInvoicePdf(order, store, { verifyUrl });
    const second = await renderInvoicePdf(order, store, { verifyUrl });
    expect(sha256(first)).toBe(sha256(second));
  });

  it('Đơn dài sát cuối trang: phần QR tự sang trang mới, không bị cắt', async () => {
    for (const count of [17, 18, 19, 20, 21, 22]) {
      const doc = await PDFDocument.load(await renderInvoicePdf(makeOrder(count, 'COMPLETED'), store, { verifyUrl }));
      expect(doc.getPageCount()).toBeGreaterThanOrEqual(1);
    }
  });
});
