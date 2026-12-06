/** Nhãn tiếng Việt cho trạng thái (dùng trên hóa đơn PDF) */
export const ORDER_STATUS_LABELS = Object.freeze({
  PENDING: 'Chờ xử lý',
  PENDING_PAYMENT: 'Chờ thanh toán',
  CONFIRMED: 'Đã xác nhận',
  SHIPPING: 'Đang giao',
  COMPLETED: 'Hoàn thành',
  CANCELLED: 'Đã hủy',
});

export const PAYMENT_STATUS_LABELS = Object.freeze({
  UNPAID: 'Chưa thanh toán',
  PENDING: 'Chờ thanh toán',
  PAID: 'Đã thanh toán',
  FAILED: 'Thanh toán không thành công',
  REFUNDED: 'Đã hoàn tiền',
});

export const PAYMENT_METHOD_LABELS = Object.freeze({
  COD: 'Thanh toán khi nhận hàng (COD)',
  BANK_TRANSFER: 'Chuyển khoản ngân hàng (VietQR)',
  ONLINE: 'Thanh toán online (dữ liệu cũ)',
});

const MONEY = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 });
const DATE_TIME = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

export const formatMoney = (value) => `${MONEY.format(Math.round(Number(value) || 0))} đ`;
/** "22/04/2026 10:07" theo giờ Việt Nam (DB lưu giờ UTC) */
export function formatDateTime(value) {
  if (!value) return '';
  const parts = Object.fromEntries(DATE_TIME.formatToParts(new Date(value)).map((p) => [p.type, p.value]));
  return `${parts.day}/${parts.month}/${parts.year} ${parts.hour}:${parts.minute}`;
}
