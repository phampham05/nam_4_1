import { env } from '../../config/env.js';
import { pool, withTransaction } from '../../config/database.js';
import * as orderRepo from '../orders/order.repository.js';
import { applyBankTransferPayment } from '../orders/order.service.js';
import * as txnRepo from './bank-transaction.repository.js';
import { BANK_PROVIDER_SEPAY, BankTxnResult, extractOrderCodes, orderCodeHex, parseSepayDate } from './payment.rules.js';
import { verifySepaySignature } from './sepay-signature.js';

/**
 * Giai đoạn 7B - tự xác nhận chuyển khoản VietQR qua webhook SePay.
 *
 * Luồng: khách quét QR (nội dung "DH-xxxxxxxx") -> ngân hàng -> SePay -> POST /payments/sepay/webhook
 *   1. Xác thực chữ ký HMAC-SHA256 / API Key (sai -> 401, không xử lý gì)
 *   2. Chống trùng theo id giao dịch của SePay (SePay có thể gửi lại nhiều lần)
 *   3. Đúng tài khoản nhận + tìm đơn theo mã trong nội dung + đủ đúng số tiền
 *      -> đơn tự chuyển Đã thanh toán + Đã xác nhận. Thiếu / thừa tiền... -> giữ nguyên đơn, admin xử lý tay.
 *   4. Mọi giao dịch đều được lưu vào bank_transaction để đối chiếu.
 * Ghi hóa đơn lên blockchain vẫn chỉ diễn ra khi admin chuyển đơn sang Hoàn thành.
 */

let configOverride = null;

/** Test dùng cấu hình riêng, không phụ thuộc file .env trên máy */
export function setSepayConfigForTest(config) {
  configOverride = config;
}

export const sepayConfig = () =>
  configOverride ?? {
    auth: env.SEPAY_WEBHOOK_AUTH,
    secret: env.SEPAY_WEBHOOK_SECRET,
    toleranceSeconds: env.SEPAY_TIMESTAMP_TOLERANCE_SECONDS,
    accountNumber: env.VIETQR_ACCOUNT_NUMBER,
  };

/** Kiểm tra request có thật sự do SePay gửi không -> { ok, reason } */
export function verifyWebhookRequest(req) {
  const config = sepayConfig();
  return verifySepaySignature({
    mode: config.auth,
    secret: config.secret,
    headers: req.headers,
    rawBody: req.rawBody,
    toleranceSeconds: config.toleranceSeconds,
  });
}

/** Đối chiếu giao dịch với đơn hàng (trong transaction) -> { result, orderId, orderCode } */
async function matchTransaction(conn, txn, config) {
  if (txn.transferType !== 'in') return { result: BankTxnResult.OUTGOING };
  if (config.accountNumber && txn.accountNumber !== config.accountNumber) return { result: BankTxnResult.WRONG_ACCOUNT };

  const codes = extractOrderCodes(txn);
  if (codes.length === 0) return { result: BankTxnResult.NO_ORDER_CODE };
  if (codes.length > 1) return { result: BankTxnResult.AMBIGUOUS_ORDER };

  const orderCode = codes[0];
  const orderIds = await txnRepo.findBankTransferOrdersByHexPrefix(conn, orderCodeHex(orderCode));
  if (orderIds.length === 0) return { result: BankTxnResult.ORDER_NOT_FOUND, orderCode };
  if (orderIds.length > 1) return { result: BankTxnResult.AMBIGUOUS_ORDER, orderCode };

  const order = await orderRepo.findOrder(conn, orderIds[0], { forUpdate: true });
  const result = await applyBankTransferPayment(conn, order, {
    amount: txn.transferAmount,
    providerTransactionId: `SEPAY:${txn.id}`,
  });
  return { result, orderId: order.id, orderCode };
}

/**
 * Xử lý 1 giao dịch SePay (đã xác thực + đã kiểm tra dữ liệu).
 * -> { duplicate: true } nếu đã xử lý trước đó, ngược lại { result, orderCode }.
 */
export async function handleSepayTransaction(txn, rawPayload) {
  if (await txnRepo.existsProviderTxn(pool, BANK_PROVIDER_SEPAY, txn.id)) return { duplicate: true };
  const config = sepayConfig();
  try {
    return await withTransaction(async (conn) => {
      const { result, orderId = null, orderCode = null } = await matchTransaction(conn, txn, config);
      // UNIQUE(provider, provider_txn_id): 2 lần gửi trùng cùng lúc -> lần sau lỗi ER_DUP_ENTRY,
      // cả transaction (kể cả cập nhật đơn) bị hủy -> đơn không bao giờ bị xử lý 2 lần.
      await txnRepo.insertBankTransaction(conn, {
        provider: BANK_PROVIDER_SEPAY,
        providerTxnId: txn.id,
        gateway: txn.gateway,
        accountNumber: txn.accountNumber,
        transferType: txn.transferType,
        amount: txn.transferAmount,
        content: txn.content,
        referenceCode: txn.referenceCode,
        transactionTime: parseSepayDate(txn.transactionDate),
        orderId,
        orderCode,
        result,
        payload: rawPayload,
      });
      return { result, orderCode };
    });
  } catch (err) {
    if (err?.code === 'ER_DUP_ENTRY') return { duplicate: true };
    throw err;
  }
}

// ===================== Quản trị: danh sách giao dịch ngân hàng =====================

const toTxnView = (row) => ({
  id: Number(row.id),
  provider: row.provider,
  providerTransactionId: row.provider_txn_id,
  gateway: row.gateway,
  accountNumber: row.account_number,
  transferType: row.transfer_type,
  amount: Number(row.amount),
  content: row.content,
  referenceCode: row.reference_code,
  transactionTime: row.transaction_time,
  orderId: row.order_id,
  orderCode: row.order_code,
  orderStatus: row.order_status ?? null,
  orderPaymentStatus: row.order_payment_status ?? null,
  orderTotal: row.order_total === null || row.order_total === undefined ? null : Number(row.order_total),
  result: row.result,
  receivedAt: row.received_at,
});

export async function listBankTransactions(query) {
  const { rows, total } = await txnRepo.listBankTransactions(pool, query);
  return {
    content: rows.map(toTxnView),
    page: query.page,
    size: query.size,
    totalElements: total,
    totalPages: Math.ceil(total / query.size),
    webhookConfigured: Boolean(sepayConfig().secret),
  };
}
