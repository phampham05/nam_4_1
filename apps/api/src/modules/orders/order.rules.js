/**
 * Quy tắc nghiệp vụ của đơn hàng - GIỮ NGUYÊN như OrdersService.java.
 * Đây là các hàm thuần (không đụng DB) nên dễ viết unit test.
 *
 * Luồng trạng thái:
 *   COD:           PENDING ─┐
 *   Chuyển khoản:  PENDING_PAYMENT ─┴─> CONFIRMED -> SHIPPING -> COMPLETED
 *   Hủy được khi:  PENDING / PENDING_PAYMENT / CONFIRMED  -> CANCELLED
 */

export const OrderStatus = Object.freeze({
  PENDING: 'PENDING',
  PENDING_PAYMENT: 'PENDING_PAYMENT',
  CONFIRMED: 'CONFIRMED',
  SHIPPING: 'SHIPPING',
  COMPLETED: 'COMPLETED',
  CANCELLED: 'CANCELLED',
});

export const PaymentStatus = Object.freeze({
  UNPAID: 'UNPAID',
  PENDING: 'PENDING',
  PAID: 'PAID',
  FAILED: 'FAILED',
  REFUNDED: 'REFUNDED',
});

/**
 * Phương thức thanh toán.
 * ONLINE chỉ còn trong dữ liệu cũ (trang thanh toán giả của bản Java đã bỏ) -> không cho tạo mới.
 */
export const PaymentMethod = Object.freeze({
  COD: 'COD',
  BANK_TRANSFER: 'BANK_TRANSFER',
  ONLINE: 'ONLINE',
  CRYPTO_ETH: 'CRYPTO_ETH', // Giai đoạn 7D: trả bằng ETH qua MetaMask (contract OrderPayment)
});
export const NEW_ORDER_PAYMENT_METHODS = Object.freeze([PaymentMethod.COD, PaymentMethod.BANK_TRANSFER, PaymentMethod.CRYPTO_ETH]);

export const PaymentProvider = Object.freeze({ MANUAL_BANK_QR: 'MANUAL_BANK_QR' });

export const PaymentSessionStatus = Object.freeze({
  PENDING: 'PENDING',
  SUCCEEDED: 'SUCCEEDED',
  EXPIRED: 'EXPIRED',
  CANCELLED: 'CANCELLED',
});

export const isPrepaid = (method) =>
  method === PaymentMethod.BANK_TRANSFER || method === PaymentMethod.ONLINE || method === PaymentMethod.CRYPTO_ETH;

/** Trạng thái ban đầu khi tạo đơn */
export function initialStatuses(paymentMethod) {
  return isPrepaid(paymentMethod)
    ? { status: OrderStatus.PENDING_PAYMENT, paymentStatus: PaymentStatus.PENDING }
    : { status: OrderStatus.PENDING, paymentStatus: PaymentStatus.UNPAID };
}

/** Các bước chuyển trạng thái hợp lệ (không cho nhảy cóc, không quay lui) */
const TRANSITIONS = Object.freeze({
  [OrderStatus.PENDING]: [OrderStatus.CONFIRMED, OrderStatus.CANCELLED],
  [OrderStatus.PENDING_PAYMENT]: [OrderStatus.CONFIRMED, OrderStatus.CANCELLED],
  [OrderStatus.CONFIRMED]: [OrderStatus.SHIPPING, OrderStatus.CANCELLED],
  [OrderStatus.SHIPPING]: [OrderStatus.COMPLETED],
  [OrderStatus.COMPLETED]: [],
  [OrderStatus.CANCELLED]: [],
});

export function isTransitionAllowed(current, next) {
  return (TRANSITIONS[current] ?? []).includes(next);
}

/** Trạng thái tiếp theo hợp lệ - giao diện admin dùng để chỉ hiện đúng các nút được phép */
export function nextStatuses(current) {
  return [...(TRANSITIONS[current] ?? [])];
}

/** Khách tự hủy được khi đơn chưa giao */
export function canCancel(status) {
  return [OrderStatus.PENDING, OrderStatus.PENDING_PAYMENT, OrderStatus.CONFIRMED].includes(status);
}

/** Trạng thái thanh toán sau khi hủy đơn */
export function cancelledPaymentStatus(paymentStatus, paymentMethod) {
  if (paymentStatus === PaymentStatus.PAID) return PaymentStatus.REFUNDED;
  if (isPrepaid(paymentMethod)) return PaymentStatus.FAILED;
  return PaymentStatus.UNPAID;
}

/** Mã đơn hiển thị cho người dùng: "DH-" + 8 ký tự đầu của id (giống buildBankTransferReference) */
export function buildOrderCode(orderId) {
  return `DH-${orderId.replace(/-/g, '').slice(0, 8).toUpperCase()}`;
}

/**
 * Link ảnh QR chuyển khoản của VietQR (miễn phí, không cần đăng ký).
 * Nội dung chuyển khoản = mã đơn -> admin đối chiếu sao kê ngân hàng rồi bấm "Xác nhận đã nhận tiền".
 */
export function buildVietQrUrl({ bankId, accountNumber, accountName, template = 'compact2' }, amount, reference) {
  const params = new URLSearchParams({
    amount: String(Math.round(Number(amount) || 0)),
    addInfo: reference,
    accountName,
  });
  return `https://img.vietqr.io/image/${encodeURIComponent(bankId)}-${encodeURIComponent(accountNumber)}-${template}.png?${params}`;
}
