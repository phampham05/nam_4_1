import { api } from '../../lib/api.js';

/** API đối chiếu giao dịch ngân hàng do SePay báo về (Giai đoạn 7B, quyền ORDER_MANAGE) */
export const paymentsApi = {
  bankTransactions: (query) => api.get('/payments/admin/bank-transactions', { query }),
};

/** Kết quả đối chiếu (khớp payment.rules.js ở backend) */
export const BANK_TXN_RESULT = {
  MATCHED: { label: 'Đã tự xác nhận', tone: 'green', hint: 'Đúng mã đơn, đủ tiền: đơn đã chuyển Đã thanh toán + Đã xác nhận' },
  AMOUNT_MISMATCH: { label: 'Sai số tiền', tone: 'amber', hint: 'Đúng mã đơn nhưng thiếu / thừa tiền: kiểm tra rồi xác nhận tay hoặc hoàn tiền' },
  ALREADY_PAID: { label: 'Đơn đã trả trước đó', tone: 'amber', hint: 'Khách chuyển thêm lần nữa: cần hoàn tiền' },
  ORDER_CLOSED: { label: 'Đơn đã hủy / xong', tone: 'red', hint: 'Tiền vào sau khi đơn đã hủy hoặc hoàn thành: cần hoàn tiền' },
  ORDER_NOT_FOUND: { label: 'Không có đơn', tone: 'red', hint: 'Có mã DH-... nhưng không có đơn chuyển khoản nào khớp' },
  NO_ORDER_CODE: { label: 'Thiếu mã đơn', tone: 'slate', hint: 'Nội dung chuyển khoản không có mã đơn' },
  AMBIGUOUS_ORDER: { label: 'Nhiều mã đơn', tone: 'slate', hint: 'Nội dung có nhiều mã đơn khác nhau' },
  WRONG_ACCOUNT: { label: 'Sai tài khoản nhận', tone: 'slate', hint: 'Tiền vào tài khoản khác VIETQR_ACCOUNT_NUMBER của cửa hàng' },
  OUTGOING: { label: 'Tiền ra', tone: 'slate', hint: 'Giao dịch chuyển tiền đi, chỉ ghi lại' },
};
