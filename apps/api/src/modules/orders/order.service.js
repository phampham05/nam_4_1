import crypto from 'node:crypto';
import { AppError } from '../../common/errors/app-error.js';
import { env } from '../../config/env.js';
import { pool, withTransaction } from '../../config/database.js';
import { clearCart, listCartItems } from '../cart/cart.repository.js';
import {
  findFrozenPdf,
  findInvoice,
  freezeInvoice,
  publishInvoice,
  revokeInvoice,
  toAdminBlockchainView,
} from '../invoices/invoice.service.js';
import { renderInvoicePdf } from './invoice-pdf.service.js';
import * as orderRepo from './order.repository.js';
import {
  buildOrderCode,
  buildVietQrUrl,
  canCancel,
  cancelledPaymentStatus,
  initialStatuses,
  isTransitionAllowed,
  nextStatuses,
  OrderStatus,
  PaymentMethod,
  PaymentProvider,
  PaymentSessionStatus,
  PaymentStatus,
} from './order.rules.js';
import * as sessionRepo from './payment-session.repository.js';
import * as cryptoService from '../crypto/crypto.service.js';
import { BankTxnResult, sameAmount } from '../payments/payment.rules.js';

// ===================== Chuyển dữ liệu DB -> dữ liệu trả ra API =====================

const toNumber = (value) => (value === null || value === undefined ? null : Number(value));

export function toPaymentSessionView(session) {
  if (!session) return null;
  return {
    sessionId: session.id,
    provider: session.provider,
    status: session.status,
    amount: toNumber(session.amount),
    reference: session.reference,
    bankName: env.VIETQR_BANK_NAME,
    accountNumber: env.VIETQR_ACCOUNT_NUMBER,
    accountHolder: env.VIETQR_ACCOUNT_NAME,
    qrUrl: session.qr_url,
    paymentUrl: session.payment_url ?? null,
    providerTransactionId: session.provider_transaction_id ?? null,
    expiresAt: session.expires_at,
    confirmedAt: session.confirmed_at,
    createdAt: session.created_at,
  };
}

/** Giống OrderResponse.java, thêm orderCode / canCancel / nextStatuses để giao diện dùng */
export function toOrderView(row, items = [], session = null, crypto = null) {
  const itemViews = items.map((item) => {
    const price = toNumber(item.price);
    return {
      id: item.id,
      bookId: item.book_id,
      title: item.title,
      image: item.image,
      quantity: item.quantity,
      price,
      lineTotal: price * item.quantity,
    };
  });
  return {
    orderId: row.id,
    orderCode: buildOrderCode(row.id),
    customerId: row.user_id,
    customerEmail: row.customer_email ?? null,
    customerName: row.customer_name ?? null,
    totalPrice: toNumber(row.total_price),
    status: row.status,
    phone: row.phone,
    address: row.address,
    latitude: row.latitude,
    longitude: row.longitude,
    paymentMethod: row.payment_method ?? PaymentMethod.COD,
    paymentStatus: row.payment_status ?? PaymentStatus.UNPAID,
    paymentReference: row.payment_reference,
    paymentSession: toPaymentSessionView(session),
    cryptoPayment: cryptoService.toCryptoView(crypto), // 7D: thanh toán ETH qua MetaMask
    createdAt: row.created_at,
    paidAt: row.paid_at,
    itemCount: itemViews.reduce((sum, i) => sum + i.quantity, 0),
    items: itemViews,
    canCancel: canCancel(row.status),
    nextStatuses: nextStatuses(row.status),
  };
}

/** Đọc lại đơn đầy đủ (sản phẩm + phiên thanh toán) */
async function loadOrderView(db, orderId, { userId } = {}) {
  const row = await orderRepo.findOrder(db, orderId, { userId });
  if (!row) throw new AppError('ORDER_NOT_FOUND');
  const items = (await orderRepo.listItemsByOrderIds(db, [row.id])).get(row.id);
  const session = await sessionRepo.findLatestSession(db, row.id);
  const crypto = await cryptoService.findCryptoPayment(db, row.id);
  return toOrderView(row, items, session, crypto);
}

async function toOrderViews(db, rows) {
  const ids = rows.map((r) => r.id);
  const [items, sessions, cryptos] = await Promise.all([
    orderRepo.listItemsByOrderIds(db, ids),
    sessionRepo.findLatestSessions(db, ids),
    cryptoService.findCryptoPayments(db, ids),
  ]);
  return rows.map((row) => toOrderView(row, items.get(row.id), sessions.get(row.id) ?? null, cryptos.get(row.id) ?? null));
}

// ===================== Phiên thanh toán VietQR =====================

const vietQrConfig = () => ({
  bankId: env.VIETQR_BANK_ID,
  accountNumber: env.VIETQR_ACCOUNT_NUMBER,
  accountName: env.VIETQR_ACCOUNT_NAME,
});

const isExpired = (session) => session.expires_at && new Date(session.expires_at).getTime() <= Date.now();

async function createBankTransferSession(db, order) {
  const reference = order.payment_reference || buildOrderCode(order.id);
  await sessionRepo.insertSession(db, {
    orderId: order.id,
    provider: PaymentProvider.MANUAL_BANK_QR,
    amount: order.total_price,
    reference,
    qrUrl: buildVietQrUrl(vietQrConfig(), order.total_price, reference),
    expiresInMinutes: env.PAYMENT_SESSION_MINUTES,
  });
}

/**
 * Lấy phiên QR đang dùng được; phiên cũ hết hạn -> đánh dấu EXPIRED và tạo phiên mới
 * (chỉ khi đơn còn đang chờ chuyển khoản). Giống getOrCreateBankTransferSession() của bản Java.
 */
async function ensureBankTransferSession(db, order) {
  if (order.payment_method !== PaymentMethod.BANK_TRANSFER) return;
  const latest = await sessionRepo.findLatestSession(db, order.id);
  const stillWaiting = order.status === OrderStatus.PENDING_PAYMENT && order.payment_status !== PaymentStatus.PAID;

  if (latest && latest.status === PaymentSessionStatus.PENDING && isExpired(latest)) {
    await sessionRepo.updateSessionStatus(db, latest.id, PaymentSessionStatus.EXPIRED);
  } else if (latest && latest.status === PaymentSessionStatus.PENDING) {
    return; // phiên còn hạn -> dùng lại
  }
  if (stillWaiting) await createBankTransferSession(db, order);
}

async function cancelPendingSession(db, orderId) {
  const latest = await sessionRepo.findLatestSession(db, orderId);
  if (latest?.status === PaymentSessionStatus.PENDING) {
    await sessionRepo.updateSessionStatus(db, latest.id, PaymentSessionStatus.CANCELLED);
  }
}

// ===================== Khách hàng =====================

/**
 * Đặt hàng từ giỏ hàng, tất cả trong 1 transaction:
 * khóa giỏ -> trừ kho từng sách (nguyên tử) -> lưu đơn + sản phẩm -> tạo mã QR (nếu chuyển khoản) -> xóa giỏ.
 * Bất kỳ bước nào lỗi (vd: hết hàng) -> rollback, kho và giỏ hàng giữ nguyên.
 */
export async function createOrder(userId, input) {
  const orderId = crypto.randomUUID();

  await withTransaction(async (conn) => {
    const cart = await listCartItems(conn, userId, { forUpdate: true });
    if (cart.length === 0) throw new AppError('CART_EMPTY');

    // Trừ kho theo thứ tự id sách cố định -> 2 đơn cùng lúc không khóa chéo nhau (deadlock)
    const lines = [...cart].sort((a, b) => a.book_id.localeCompare(b.book_id));
    const items = [];
    let total = 0;
    for (const line of lines) {
      if (line.deleted_at) throw new AppError('BOOK_NOT_FOUND');
      if (!(await orderRepo.decrementStock(conn, line.book_id, line.quantity))) throw new AppError('OUT_OF_STOCK');
      const price = Number(line.unit_price ?? 0); // giá HIỆN TẠI của sách, không tin giá do client gửi
      total += price * line.quantity;
      items.push({
        id: crypto.randomUUID(),
        bookId: line.book_id,
        title: line.title,
        image: line.image,
        price,
        quantity: line.quantity,
      });
    }

    const { status, paymentStatus } = initialStatuses(input.paymentMethod);
    const isBankTransfer = input.paymentMethod === PaymentMethod.BANK_TRANSFER;
    await orderRepo.insertOrder(conn, {
      id: orderId,
      userId,
      phone: input.phone,
      address: input.address,
      latitude: input.latitude,
      longitude: input.longitude,
      status,
      paymentMethod: input.paymentMethod,
      paymentStatus,
      paymentReference: isBankTransfer ? buildOrderCode(orderId) : null,
      totalPrice: total,
    });
    await orderRepo.insertOrderItems(conn, orderId, items);

    if (isBankTransfer) {
      await createBankTransferSession(conn, await orderRepo.findOrder(conn, orderId));
    }
    await clearCart(conn, userId);
  });

  return loadOrderView(pool, orderId);
}

export async function getMyOrders(userId) {
  return toOrderViews(pool, await orderRepo.listOrdersByUser(pool, userId));
}

export async function getMyOrder(userId, orderId) {
  return loadOrderView(pool, orderId, { userId });
}

/** Mở màn hình thanh toán: trả về mã QR còn hạn (hết hạn -> tạo mã mới) */
export async function getMyPaymentSession(userId, orderId) {
  await withTransaction(async (conn) => {
    const order = await orderRepo.findOrder(conn, orderId, { userId, forUpdate: true });
    if (!order) throw new AppError('ORDER_NOT_FOUND');
    await ensureBankTransferSession(conn, order);
  });
  return loadOrderView(pool, orderId, { userId });
}

/** Hủy đơn: hoàn lại kho, cập nhật trạng thái thanh toán, hủy mã QR đang chờ */
async function cancelOrderInTransaction(conn, order) {
  await orderRepo.restoreStockForOrder(conn, order.id);
  await orderRepo.updateOrder(conn, order.id, {
    status: OrderStatus.CANCELLED,
    paymentStatus: cancelledPaymentStatus(order.payment_status, order.payment_method),
  });
  await cancelPendingSession(conn, order.id);
}

export async function cancelMyOrder(userId, orderId) {
  await withTransaction(async (conn) => {
    const order = await orderRepo.findOrder(conn, orderId, { userId, forUpdate: true });
    if (!order) throw new AppError('ORDER_NOT_FOUND');
    if (!canCancel(order.status)) throw new AppError('ORDER_CANNOT_BE_CANCELLED');
    await cancelOrderInTransaction(conn, order);
  });
  await cryptoService.onOrderCancelled(orderId); // đơn đã trả bằng ETH -> hoàn tiền on-chain
  return loadOrderView(pool, orderId, { userId });
}

// ===================== Quản trị (ADMIN, STAFF có quyền ORDER_MANAGE) =====================

export async function listOrders(query) {
  const { rows, total } = await orderRepo.listOrdersAdmin(pool, query);
  return {
    content: await toOrderViews(pool, rows),
    page: query.page,
    size: query.size,
    totalElements: total,
    totalPages: Math.ceil(total / query.size),
  };
}

export async function getOrderStats() {
  return orderRepo.getOrderStats(pool);
}

export async function getOrder(orderId) {
  return loadOrderView(pool, orderId);
}

/**
 * Đổi trạng thái đơn theo đúng luồng (giống updateOrderStatus() của bản Java).
 * Chuyển sang COMPLETED -> tạo hóa đơn bản chốt (cùng transaction) rồi ghi lên blockchain (sau khi lưu xong).
 */
export async function updateStatus(orderId, nextStatus) {
  let completedNow = false;
  let cancelledNow = false;
  await withTransaction(async (conn) => {
    const order = await orderRepo.findOrder(conn, orderId, { forUpdate: true });
    if (!order) throw new AppError('ORDER_NOT_FOUND');
    if (order.status === nextStatus) return;
    if (!isTransitionAllowed(order.status, nextStatus)) throw new AppError('ORDER_STATUS_TRANSITION_NOT_ALLOWED');

    // Đơn trả trước (chuyển khoản, ETH) phải nhận được tiền rồi mới được xác nhận đơn
    if (
      nextStatus === OrderStatus.CONFIRMED &&
      (order.payment_method === PaymentMethod.BANK_TRANSFER || order.payment_method === PaymentMethod.CRYPTO_ETH) &&
      order.payment_status !== PaymentStatus.PAID
    ) {
      throw new AppError('ORDER_STATUS_TRANSITION_NOT_ALLOWED');
    }

    if (nextStatus === OrderStatus.CANCELLED) {
      await cancelOrderInTransaction(conn, order);
      cancelledNow = true;
      return;
    }

    // Giao COD thành công = đã thu tiền
    const codCollected =
      nextStatus === OrderStatus.COMPLETED &&
      order.payment_method === PaymentMethod.COD &&
      order.payment_status !== PaymentStatus.PAID;
    await orderRepo.updateOrder(conn, orderId, {
      status: nextStatus,
      ...(codCollected ? { paymentStatus: PaymentStatus.PAID, markPaidNow: true } : {}),
    });

    if (nextStatus === OrderStatus.COMPLETED) {
      await freezeInvoice(conn, await loadOrderView(conn, orderId));
      completedNow = true;
    }
  });
  // Ghi blockchain SAU khi transaction đã lưu: chain tắt cũng không làm hỏng việc hoàn thành đơn
  if (completedNow) await publishInvoice(orderId);
  // 7D: tiền ETH đang được contract giữ -> hoàn thành thì giải ngân cho shop, hủy thì hoàn về ví khách
  if (completedNow) await cryptoService.onOrderCompleted(orderId);
  if (cancelledNow) await cryptoService.onOrderCancelled(orderId);
  return loadOrderView(pool, orderId);
}

/**
 * Ghi nhận đơn chuyển khoản ĐÃ NHẬN TIỀN (dùng chung cho admin bấm tay và webhook SePay):
 * đơn đang chờ -> Đã thanh toán + Đã xác nhận; phiên thanh toán mới nhất -> SUCCEEDED (lưu nguồn xác nhận).
 * Gọi trong transaction, đơn đã được khóa (SELECT ... FOR UPDATE).
 */
async function markBankTransferPaid(conn, order, providerTransactionId) {
  const waiting = order.status === OrderStatus.PENDING || order.status === OrderStatus.PENDING_PAYMENT;
  await orderRepo.updateOrder(conn, order.id, {
    paymentStatus: PaymentStatus.PAID,
    paymentReference: order.payment_reference || buildOrderCode(order.id),
    markPaidNow: true,
    ...(waiting ? { status: OrderStatus.CONFIRMED } : {}),
  });

  let session = await sessionRepo.findLatestSession(conn, order.id);
  if (!session) {
    await createBankTransferSession(conn, order);
    session = await sessionRepo.findLatestSession(conn, order.id);
  }
  await sessionRepo.updateSessionStatus(conn, session.id, PaymentSessionStatus.SUCCEEDED, {
    providerTransactionId: String(providerTransactionId).slice(0, 64),
  });
}

/**
 * Admin xác nhận đã nhận tiền chuyển khoản (sau khi đối chiếu sao kê theo nội dung "DH-xxxx").
 * Lưu lại email người xác nhận vào phiên thanh toán để tra cứu sau này.
 */
export async function confirmBankTransfer(orderId, confirmedBy) {
  await withTransaction(async (conn) => {
    const order = await orderRepo.findOrder(conn, orderId, { forUpdate: true });
    if (!order) throw new AppError('ORDER_NOT_FOUND');
    if (order.payment_status === PaymentStatus.PAID) throw new AppError('PAYMENT_ALREADY_COMPLETED');
    if (order.payment_method !== PaymentMethod.BANK_TRANSFER) throw new AppError('PAYMENT_METHOD_NOT_SUPPORTED');
    if (order.status === OrderStatus.CANCELLED || order.status === OrderStatus.COMPLETED) {
      throw new AppError('ORDER_STATUS_TRANSITION_NOT_ALLOWED');
    }
    await markBankTransferPaid(conn, order, `MANUAL:${confirmedBy}`);
  });
  return loadOrderView(pool, orderId);
}

/**
 * Giai đoạn 7B: tiền chuyển khoản do SePay báo về (gọi từ module payments, trong transaction, đơn đã khóa).
 * Chỉ tự xác nhận khi ĐỦ ĐÚNG số tiền và đơn còn chờ thanh toán; còn lại trả lý do để ghi vào bank_transaction
 * cho admin xử lý tay (đơn giữ nguyên trạng thái).
 */
export async function applyBankTransferPayment(conn, order, { amount, providerTransactionId }) {
  if (order.payment_status === PaymentStatus.PAID) return BankTxnResult.ALREADY_PAID;
  if (order.status === OrderStatus.CANCELLED || order.status === OrderStatus.COMPLETED) return BankTxnResult.ORDER_CLOSED;
  if (!sameAmount(order.total_price, amount)) return BankTxnResult.AMOUNT_MISMATCH;
  await markBankTransferPaid(conn, order, providerTransactionId);
  return BankTxnResult.MATCHED;
}

// ===================== Hóa đơn PDF =====================

/**
 * File PDF hóa đơn. Truyền userId -> khách chỉ tải được hóa đơn của chính mình.
 * Đơn đã có hóa đơn bản chốt (đã hoàn thành) -> trả ĐÚNG file đã chốt (khớp mã băm trên blockchain).
 * Đơn chưa hoàn thành -> tạo file mới theo dữ liệu hiện tại.
 */
export async function getInvoicePdf(orderId, { userId } = {}) {
  const order = await loadOrderView(pool, orderId, { userId });
  const frozen = await findFrozenPdf(pool, orderId);
  const buffer = frozen ?? (await renderInvoicePdf(order, await orderRepo.getStoreInfo(pool)));
  return { buffer, fileName: `hoa-don-${order.orderCode}.pdf` };
}

// ===================== Hóa đơn điện tử trên blockchain (admin) =====================

/**
 * Trạng thái blockchain của 1 đơn + các thao tác được phép.
 * canRevoke = người đang xem có quyền thu hồi (INVOICE_REVOKE) hay không -> ẩn nút với STAFF.
 */
export async function getOrderBlockchain(orderId, { canRevoke = true } = {}) {
  const order = await orderRepo.findOrder(pool, orderId);
  if (!order) throw new AppError('ORDER_NOT_FOUND');
  const view = toAdminBlockchainView(await findInvoice(pool, orderId), order.status);
  return { ...view, canRevoke: view.canRevoke && canRevoke };
}

/**
 * "Phát hành lên chain" (đơn hoàn thành trước khi có tính năng này -> tạo bản chốt rồi ghi)
 * và "Thử lại" (hóa đơn đang PENDING do lần trước chain tắt). Đã ghi rồi -> không làm gì thêm.
 */
export async function issueOrderInvoice(orderId, options) {
  await withTransaction(async (conn) => {
    const order = await orderRepo.findOrder(conn, orderId, { forUpdate: true });
    if (!order) throw new AppError('ORDER_NOT_FOUND');
    if (order.status !== OrderStatus.COMPLETED) throw new AppError('INVOICE_NOT_ISSUABLE');
    if (!(await findInvoice(conn, orderId))) await freezeInvoice(conn, await loadOrderView(conn, orderId));
  });
  await publishInvoice(orderId);
  return getOrderBlockchain(orderId, options);
}

/** Thu hồi hóa đơn (trả hàng / hoàn tiền): ghi thêm giao dịch thu hồi lên chain, đơn giữ nguyên trạng thái */
export async function revokeOrderInvoice(orderId, reason, revokedBy) {
  const order = await orderRepo.findOrder(pool, orderId);
  if (!order) throw new AppError('ORDER_NOT_FOUND');
  await revokeInvoice(orderId, reason, revokedBy);
  await cryptoService.onInvoiceRevoked(orderId, reason); // 7D: đơn trả bằng ETH -> hoàn tiền từ số dư của shop
  return getOrderBlockchain(orderId);
}
