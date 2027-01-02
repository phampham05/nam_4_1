/** Nhãn + màu cho trạng thái đơn hàng / thanh toán (khớp với order.rules.js ở backend) */

export const ORDER_STATUS = {
  PENDING: { label: 'Chờ xử lý', tone: 'amber' },
  PENDING_PAYMENT: { label: 'Chờ thanh toán', tone: 'amber' },
  CONFIRMED: { label: 'Đã xác nhận', tone: 'blue' },
  SHIPPING: { label: 'Đang giao', tone: 'blue' },
  COMPLETED: { label: 'Hoàn thành', tone: 'green' },
  CANCELLED: { label: 'Đã hủy', tone: 'red' },
};

export const PAYMENT_STATUS = {
  UNPAID: { label: 'Chưa thanh toán', tone: 'slate' },
  PENDING: { label: 'Chờ chuyển khoản', tone: 'amber' },
  PAID: { label: 'Đã thanh toán', tone: 'green' },
  FAILED: { label: 'Không thành công', tone: 'red' },
  REFUNDED: { label: 'Đã hoàn tiền', tone: 'slate' },
};

export const PAYMENT_METHOD = {
  COD: { label: 'COD', long: 'Thanh toán khi nhận hàng (COD)', icon: 'local_shipping' },
  BANK_TRANSFER: { label: 'Chuyển khoản', long: 'Chuyển khoản ngân hàng (VietQR)', icon: 'qr_code_2' },
  ONLINE: { label: 'Online (cũ)', long: 'Thanh toán online (dữ liệu cũ)', icon: 'credit_card' },
  CRYPTO_ETH: { label: 'ETH (MetaMask)', long: 'Ví MetaMask (ETH, chain Anvil local)', icon: 'account_balance_wallet' },
};

/** Trạng thái tiền ETH trên contract OrderPayment (7D) */
export const CRYPTO_STATUS = {
  QUOTED: { label: 'Đã báo giá, chờ trả', tone: 'amber' },
  HELD: { label: 'Contract đang giữ tiền', tone: 'blue' },
  RELEASED: { label: 'Đã giải ngân cho shop', tone: 'green' },
  REFUNDED: { label: 'Đã hoàn về ví khách', tone: 'red' },
};

/** Nút chuyển trạng thái: backend trả về nextStatuses, giao diện chỉ hiện đúng các nút đó */
export const STATUS_ACTIONS = {
  CONFIRMED: { label: 'Xác nhận đơn', icon: 'task_alt', variant: 'primary' },
  SHIPPING: { label: 'Bắt đầu giao hàng', icon: 'local_shipping', variant: 'primary' },
  COMPLETED: { label: 'Đã giao thành công', icon: 'inventory', variant: 'primary' },
  CANCELLED: { label: 'Hủy đơn', icon: 'cancel', variant: 'danger-ghost' },
};

export const metaOf = (map, key) => map[key] ?? { label: key ?? '—', tone: 'slate' };

/** Đơn chuyển khoản còn chờ admin xác nhận đã nhận tiền */
export const awaitsTransferConfirmation = (order) =>
  order.paymentMethod === 'BANK_TRANSFER' &&
  order.paymentStatus !== 'PAID' &&
  order.status !== 'CANCELLED' &&
  order.status !== 'COMPLETED';
