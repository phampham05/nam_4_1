import { formatEther } from 'ethers';
import { AppError } from '../../common/errors/app-error.js';
import { env } from '../../config/env.js';
import { pool, withTransaction } from '../../config/database.js';
import { orderKeyOf, serializeChainWrite } from '../invoices/invoice.chain.js';
import * as orderRepo from '../orders/order.repository.js';
import { buildOrderCode, OrderStatus, PaymentMethod, PaymentStatus } from '../orders/order.rules.js';
import { getSettings } from '../settings/settings.service.js';
import { describeChainError, encodePayOrder, getCryptoClient } from './crypto.chain.js';
import * as repo from './crypto.repository.js';
import { CryptoStatus, fromUnix, vndToWei } from './crypto.rules.js';

/**
 * Thanh toán đơn hàng bằng ETH qua ví MetaMask (contract OrderPayment, chain Anvil local).
 *
 * 1. createQuote : khách kết nối ví -> server tính số wei theo tỉ giá trong Cài đặt, KÝ báo giá (ECDSA) và trả về
 *                  dữ liệu giao dịch payOrder để MetaMask gửi. Contract tự kiểm chữ ký / số tiền / hạn.
 * 2. syncPayment : đọc TRẠNG THÁI TRÊN CHAIN (không tin dữ liệu trình duyệt gửi lên). Khách đã trả -> đơn
 *                  chuyển Đã thanh toán + Đã xác nhận (giống VietQR).
 * 3. Sau khi đơn đổi trạng thái (gọi từ order.service, SAU khi lưu DB):
 *      Hoàn thành -> releasePayment (giải ngân cho shop); Hủy -> refundPayment (hoàn về ví khách);
 *      Thu hồi hóa đơn -> refundPayment từ số dư của shop.
 *    Lỗi chain (chain tắt...) không làm hỏng thao tác với đơn: lưu vào last_error, admin bấm "Đồng bộ" để làm lại.
 * Mọi giao dịch ghi chain dùng chung hàng đợi với hóa đơn (cùng 1 ví) -> không trùng nonce.
 */

const MAX_REASON_BYTES = 200;

/** Cắt chuỗi theo số BYTE UTF-8 (contract giới hạn lý do 200 byte; chữ Việt có dấu chiếm 2-3 byte) */
export function truncateUtf8(text, maxBytes = MAX_REASON_BYTES) {
  let out = '';
  for (const ch of String(text)) {
    if (Buffer.byteLength(out + ch, 'utf8') > maxBytes) break;
    out += ch;
  }
  return out;
}

const orderKeyFor = (orderId) => orderKeyOf(buildOrderCode(orderId));

/** Thông tin thanh toán ETH trả kèm đơn hàng (null nếu đơn chưa từng báo giá) */
export function toCryptoView(row) {
  if (!row) return null;
  return {
    status: row.status,
    chainId: Number(row.chain_id),
    contractAddress: row.contract_address,
    orderKey: row.order_key,
    ethVndRate: Number(row.eth_vnd_rate),
    amountWei: row.amount_wei,
    amountEth: formatEther(BigInt(row.amount_wei)),
    payer: row.payer_address,
    quoteExpiresAt: row.quote_expires_at,
    payTxHash: row.pay_tx_hash,
    paidAt: row.paid_at,
    releaseTxHash: row.release_tx_hash,
    refundTxHash: row.refund_tx_hash,
    refundReason: row.refund_reason,
    lastError: row.last_error,
  };
}

export const findCryptoPayment = (db, orderId) => repo.findByOrderId(db, orderId);
export const findCryptoPayments = (db, orderIds) => repo.findByOrderIds(db, orderIds);

// ===================== 1. Báo giá =====================

export async function createQuote(userId, orderId, payer) {
  const client = getCryptoClient();
  if (!client.configured) await client.signQuote(); // ném lỗi CRYPTO_NOT_CONFIGURED kèm lý do

  const order = await orderRepo.findOrder(pool, orderId, { userId });
  if (!order) throw new AppError('ORDER_NOT_FOUND');
  const waiting =
    order.payment_method === PaymentMethod.CRYPTO_ETH &&
    order.status === OrderStatus.PENDING_PAYMENT &&
    order.payment_status !== PaymentStatus.PAID;
  if (!waiting) throw new AppError('CRYPTO_ORDER_NOT_PAYABLE');

  // Khách đã trả rồi (vd: đóng tab trước khi web kịp báo) -> đồng bộ, không báo giá lần 2
  const orderKey = orderKeyFor(order.id);
  if ((await client.getPayment(orderKey)).status !== 'NONE') {
    await syncPayment(orderId, { userId });
    throw new AppError('CRYPTO_ORDER_NOT_PAYABLE', 'This order has already been paid on the blockchain');
  }

  const { ethVndRate } = await getSettings();
  const amountWei = vndToWei(order.total_price, ethVndRate).toString();
  const expiresAt = Math.floor(Date.now() / 1000) + env.PAYMENT_SESSION_MINUTES * 60;
  const signature = await client.signQuote({ orderKey, payer, amountWei, expiresAt });

  await repo.upsertQuote(pool, {
    orderId,
    orderKey,
    chainId: client.chainId,
    contractAddress: client.contractAddress,
    ethVndRate,
    amountWei,
    payer,
    expiresAt: fromUnix(expiresAt),
  });

  return {
    orderId,
    orderCode: buildOrderCode(order.id),
    chainId: client.chainId,
    rpcUrl: env.CHAIN_PUBLIC_RPC_URL,
    contractAddress: client.contractAddress,
    orderKey,
    payer,
    totalVnd: Number(order.total_price),
    ethVndRate,
    amountWei,
    amountEth: formatEther(BigInt(amountWei)),
    expiresAt: fromUnix(expiresAt),
    signature,
    // MetaMask gửi đúng giao dịch này (eth_sendTransaction) -> trình duyệt không cần tự mã hóa ABI
    tx: {
      to: client.contractAddress,
      value: `0x${BigInt(amountWei).toString(16)}`,
      data: encodePayOrder({ orderKey, amountWei, expiresAt, signature }),
    },
  };
}

// ===================== 2. Đồng bộ trạng thái đã trả từ chain =====================

/**
 * Đọc contract: khách đã trả -> ghi nhận vào DB. Trả về true nếu chain đã có thanh toán.
 * Gọi bởi khách (sau khi MetaMask gửi giao dịch), khi báo giá lại, và khi admin bấm "Đồng bộ".
 */
export async function syncPayment(orderId, { userId } = {}) {
  const client = getCryptoClient();
  const order = await orderRepo.findOrder(pool, orderId, { userId });
  if (!order) throw new AppError('ORDER_NOT_FOUND');
  if (order.payment_method !== PaymentMethod.CRYPTO_ETH) throw new AppError('CRYPTO_ORDER_NOT_PAYABLE');

  const orderKey = orderKeyFor(order.id);
  const onChain = await client.getPayment(orderKey);
  if (onChain.status === 'NONE') return false;
  const payTxHash = await client.findPaidTx(orderKey).catch(() => null);

  let refundAfterCommit = false;
  await withTransaction(async (conn) => {
    const locked = await orderRepo.findOrder(conn, orderId, { forUpdate: true });
    const row = await repo.findByOrderId(conn, orderId, { forUpdate: true });
    if (!row) throw new AppError('CRYPTO_PAYMENT_MISMATCH', 'Paid on-chain but this server never issued a quote');
    if (row.status !== CryptoStatus.QUOTED) return; // đã ghi nhận trước đó

    await repo.updatePayment(conn, orderId, {
      status: onChain.status, // HELD (thường gặp) / RELEASED / REFUNDED
      payer: onChain.payer,
      amountWei: onChain.amountWei,
      payTxHash: payTxHash ?? undefined,
      paidAt: fromUnix(onChain.paidAt),
      lastError: null,
    });

    const closed = locked.status === OrderStatus.CANCELLED || locked.status === OrderStatus.COMPLETED;
    if (!closed && locked.payment_status !== PaymentStatus.PAID) {
      await orderRepo.updateOrder(conn, orderId, {
        paymentStatus: PaymentStatus.PAID,
        markPaidNow: true,
        ...(locked.status === OrderStatus.PENDING_PAYMENT ? { status: OrderStatus.CONFIRMED } : {}),
      });
    }
    // Khách trả SAU khi đơn đã hủy -> hoàn tiền ngay
    refundAfterCommit = locked.status === OrderStatus.CANCELLED && onChain.status === 'HELD';
  });

  if (refundAfterCommit) await refund(orderId, 'Đơn hàng đã hủy trước khi nhận được thanh toán');
  return true;
}

/** Khách bấm "Kiểm tra thanh toán" / web tự hỏi sau khi gửi giao dịch */
export async function confirmMyPayment(userId, orderId) {
  const paid = await syncPayment(orderId, { userId });
  if (!paid) throw new AppError('CRYPTO_PAYMENT_NOT_FOUND');
}

// ===================== 3. Giải ngân / hoàn tiền theo trạng thái đơn =====================

/** Chạy 1 giao dịch ghi chain trong hàng đợi chung; lỗi -> lưu last_error, KHÔNG ném ra ngoài */
function runChainWrite(orderId, work) {
  return serializeChainWrite(async () => {
    try {
      await work(getCryptoClient());
    } catch (err) {
      await repo.updatePayment(pool, orderId, { lastError: truncateUtf8(describeChainError(err).message, 255) });
    }
  });
}

async function release(orderId) {
  await runChainWrite(orderId, async (client) => {
    const row = await repo.findByOrderId(pool, orderId);
    if (row?.status !== CryptoStatus.HELD) return;
    const { txHash } = await client.release(row.order_key);
    await repo.updatePayment(pool, orderId, { status: CryptoStatus.RELEASED, releaseTxHash: txHash, lastError: null });
  });
}

async function refund(orderId, reason) {
  await runChainWrite(orderId, async (client) => {
    const row = await repo.findByOrderId(pool, orderId);
    if (row?.status !== CryptoStatus.HELD && row?.status !== CryptoStatus.RELEASED) return;
    const text = truncateUtf8(reason);
    const { txHash } = await client.refund(row.order_key, text);
    await repo.updatePayment(pool, orderId, {
      status: CryptoStatus.REFUNDED,
      refundTxHash: txHash,
      refundReason: text,
      lastError: null,
    });
    await orderRepo.updateOrder(pool, orderId, { paymentStatus: PaymentStatus.REFUNDED });
  });
}

/** Đơn vừa Hoàn thành -> giải ngân cho shop */
export async function onOrderCompleted(orderId) {
  if ((await repo.findByOrderId(pool, orderId))?.status === CryptoStatus.HELD) await release(orderId);
}

/** Đơn vừa bị hủy -> hoàn tiền (kể cả khi khách vừa trả mà web chưa kịp báo) */
export async function onOrderCancelled(orderId) {
  const row = await repo.findByOrderId(pool, orderId);
  if (!row) return;
  if (row.status === CryptoStatus.QUOTED) {
    await syncPayment(orderId).catch(() => false); // đã trả trên chain -> syncPayment tự hoàn tiền
    return;
  }
  if (row.status === CryptoStatus.HELD) await refund(orderId, 'Đơn hàng bị hủy');
}

/** Hóa đơn bị thu hồi sau khi hoàn thành (trả hàng) -> hoàn tiền từ số dư của shop */
export async function onInvoiceRevoked(orderId, reason) {
  const row = await repo.findByOrderId(pool, orderId);
  if (row?.status === CryptoStatus.RELEASED || row?.status === CryptoStatus.HELD) {
    await refund(orderId, `Thu hồi hóa đơn: ${reason}`);
  }
}

/** Admin bấm "Đồng bộ on-chain": ghi nhận thanh toán còn thiếu + làm lại giải ngân / hoàn tiền bị lỗi */
export async function syncForAdmin(orderId) {
  await syncPayment(orderId);
  const order = await orderRepo.findOrder(pool, orderId);
  const row = await repo.findByOrderId(pool, orderId);
  if (row?.status === CryptoStatus.HELD && order.status === OrderStatus.COMPLETED) await release(orderId);
  if (row?.status === CryptoStatus.HELD && order.status === OrderStatus.CANCELLED) await refund(orderId, 'Đơn hàng bị hủy');
}
