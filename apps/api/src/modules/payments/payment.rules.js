/**
 * Quy tắc xử lý giao dịch ngân hàng do SePay báo về (Giai đoạn 7B).
 * Hàm thuần (không truy cập DB) -> dễ viết unit test.
 */

export const BANK_PROVIDER_SEPAY = 'SEPAY';

/** Kết quả đối chiếu 1 giao dịch ngân hàng với đơn hàng (cột bank_transaction.result) */
export const BankTxnResult = Object.freeze({
  MATCHED: 'MATCHED', // đúng mã đơn + đủ tiền -> đơn tự chuyển Đã thanh toán + Đã xác nhận
  AMOUNT_MISMATCH: 'AMOUNT_MISMATCH', // đúng mã đơn nhưng thiếu / thừa tiền -> admin xử lý tay
  ORDER_NOT_FOUND: 'ORDER_NOT_FOUND', // có mã DH-xxxx nhưng không có đơn chuyển khoản nào khớp
  NO_ORDER_CODE: 'NO_ORDER_CODE', // nội dung không chứa mã đơn
  AMBIGUOUS_ORDER: 'AMBIGUOUS_ORDER', // nội dung có nhiều mã đơn khác nhau / mã trùng nhiều đơn
  ALREADY_PAID: 'ALREADY_PAID', // đơn đã thanh toán trước đó (khách chuyển 2 lần)
  ORDER_CLOSED: 'ORDER_CLOSED', // đơn đã hủy / đã hoàn thành -> cần hoàn tiền tay
  WRONG_ACCOUNT: 'WRONG_ACCOUNT', // tiền vào tài khoản khác tài khoản nhận của cửa hàng
  OUTGOING: 'OUTGOING', // giao dịch tiền RA -> chỉ ghi lại
});

/**
 * Lấy mã đơn trong nội dung chuyển khoản. Mã đơn: "DH-" + 8 ký tự hex đầu của id đơn (buildOrderCode).
 * Nhiều app ngân hàng bỏ dấu "-" và đổi chữ hoa/thường -> chấp nhận "DH-B9688D6A", "DHB9688D6A", "dhb9688d6a".
 * Trả về danh sách mã KHÁC NHAU dạng chuẩn "DH-XXXXXXXX" (gồm cả trường `code` SePay tự tách nếu có).
 */
export function extractOrderCodes({ code, content } = {}) {
  const found = new Set();
  const pattern = /(?<![0-9A-Z])DH-?([0-9A-F]{8})(?![0-9A-F])/gi;
  for (const text of [code, content]) {
    if (typeof text !== 'string' || !text) continue;
    for (const match of text.matchAll(pattern)) found.add(`DH-${match[1].toUpperCase()}`);
  }
  return [...found];
}

/** "DH-B9688D6A" -> "B9688D6A" (8 ký tự hex đầu của id đơn) */
export const orderCodeHex = (orderCode) => orderCode.slice(3);

/** SePay gửi giờ Việt Nam dạng "YYYY-MM-DD HH:mm:ss" -> giữ nguyên nếu đúng định dạng, sai -> null */
export function parseSepayDate(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value) ? value : null;
}

/** So số tiền: đơn lưu DECIMAL (chuỗi), SePay gửi số nguyên VND */
export const sameAmount = (orderTotal, transferAmount) => Math.round(Number(orderTotal)) === Number(transferAmount);
