import crypto from 'node:crypto';
import { AppError } from '../../common/errors/app-error.js';
import { pool } from '../../config/database.js';
import { env } from '../../config/env.js';
import { renderInvoicePdf } from '../orders/invoice-pdf.service.js';
import { getStoreInfo } from '../orders/order.repository.js';
import { getChainClient, orderKeyOf, serializeChainWrite } from './invoice.chain.js';
import * as repo from './invoice.repository.js';

/**
 * Hóa đơn điện tử trên blockchain (Giai đoạn 5B).
 *
 * Luồng:
 * 1. Đơn chuyển sang COMPLETED -> freezeInvoice(): tạo PDF "bản chốt" (có mã QR xác thực),
 *    băm SHA-256, lưu vào DB với trạng thái PENDING. Chạy CHUNG transaction với việc đổi trạng thái đơn.
 * 2. Sau khi lưu xong -> publishInvoice(): ghi (mã đơn đã băm, SHA-256, tổng tiền) lên contract.
 *    Chain tắt / lỗi -> giữ PENDING + ghi lại lỗi, admin bấm "Thử lại" sau. Đơn hàng KHÔNG bị ảnh hưởng.
 * 3. Trả hàng / hoàn tiền -> revokeInvoice(): ghi thêm giao dịch thu hồi (không xóa gì cả).
 * 4. Ai cũng xác thực được: so SHA-256 của file với mã trên chain (verifyPublic).
 */

export const InvoiceStatus = Object.freeze({ PENDING: 'PENDING', ISSUED: 'ISSUED', REVOKED: 'REVOKED' });

export const verifyUrlOf = (orderCode) => `${env.PUBLIC_VERIFY_URL}/verify/${orderCode}`;
export const sha256Hex = (buffer) => crypto.createHash('sha256').update(buffer).digest('hex');

const chainInfo = (chain) => ({ contractAddress: chain.contractAddress, chainId: chain.chainId, configured: chain.configured });

// ===================== Tạo bản chốt + ghi lên chain =====================

/**
 * Tạo hóa đơn bản chốt cho đơn đã hoàn thành (gọi bên trong transaction đang khóa đơn).
 * Đã có bản chốt -> giữ nguyên, không tạo lại (mã băm không bao giờ đổi).
 * @param conn  connection trong transaction
 * @param order dữ liệu đơn (toOrderView) - đã ở trạng thái COMPLETED
 */
export async function freezeInvoice(conn, order) {
  if (order.status !== 'COMPLETED') throw new AppError('INVOICE_NOT_ISSUABLE');
  const existing = await repo.findByOrderId(conn, order.orderId, { forUpdate: true });
  if (existing) return existing;

  const store = await getStoreInfo(conn);
  const pdfFile = await renderInvoicePdf(order, store, { verifyUrl: verifyUrlOf(order.orderCode) });
  await repo.insertInvoice(conn, {
    orderId: order.orderId,
    orderCode: order.orderCode,
    orderKey: orderKeyOf(order.orderCode),
    pdfSha256: sha256Hex(pdfFile),
    pdfFile,
    totalAmount: Math.round(order.totalPrice),
  });
  return repo.findByOrderId(conn, order.orderId);
}

/**
 * Ghi hóa đơn đang PENDING lên blockchain. KHÔNG ném lỗi blockchain ra ngoài:
 * thất bại thì lưu lại lỗi (last_error) để admin thử lại. Trả về dòng hóa đơn mới nhất.
 */
export function publishInvoice(orderId) {
  return serializeChainWrite(async () => {
    const row = await repo.findByOrderId(pool, orderId);
    if (!row || row.status !== InvoiceStatus.PENDING) return row;

    const chain = getChainClient();
    try {
      const onChain = await chain.getInvoice(row.order_key);
      if (onChain.exists) {
        // Chain đã có hóa đơn cho mã đơn này (vd: lần trước ghi xong nhưng DB chưa kịp lưu)
        if (onChain.pdfHash !== row.pdf_sha256) throw new AppError('INVOICE_CHAIN_CONFLICT');
        const tx = await chain.findIssueTx(row.order_key).catch(() => null);
        await repo.markIssued(pool, orderId, { ...tx, issuedAt: onChain.issuedAt });
        if (onChain.revokedAt) {
          await repo.markRevoked(pool, orderId, { reason: onChain.revokeReason, revokedAt: onChain.revokedAt });
        }
      } else {
        await repo.markIssued(pool, orderId, await chain.issue(row.order_key, row.pdf_sha256, row.total_amount));
      }
    } catch (err) {
      if (!(err instanceof AppError)) throw err; // lỗi DB / lỗi lập trình -> báo ra ngoài
      await repo.markIssueFailed(pool, orderId, `${err.def.code}: ${err.message}`);
    }
    return repo.findByOrderId(pool, orderId);
  });
}

/** Thu hồi hóa đơn đã ghi lên chain (trả hàng / hoàn tiền). Không đổi trạng thái đơn. */
export function revokeInvoice(orderId, reason, revokedBy) {
  return serializeChainWrite(async () => {
    const row = await repo.findByOrderId(pool, orderId);
    if (!row) throw new AppError('INVOICE_NOT_FOUND');
    if (row.status === InvoiceStatus.REVOKED) throw new AppError('INVOICE_ALREADY_REVOKED');
    if (row.status !== InvoiceStatus.ISSUED) throw new AppError('INVOICE_NOT_REVOCABLE');

    const chain = getChainClient();
    try {
      const result = await chain.revoke(row.order_key, reason);
      await repo.markRevoked(pool, orderId, { reason, txHash: result.txHash, revokedAt: result.revokedAt, revokedBy });
    } catch (err) {
      if (!(err instanceof AppError) || err.errorKey !== 'INVOICE_ALREADY_REVOKED') throw err;
      // Chain đã thu hồi từ trước -> đồng bộ DB theo chain (chain là nguồn sự thật)
      const onChain = await chain.getInvoice(row.order_key);
      await repo.markRevoked(pool, orderId, { reason: onChain.revokeReason ?? reason, revokedAt: onChain.revokedAt, revokedBy });
    }
    return repo.findByOrderId(pool, orderId);
  });
}

// ===================== Dữ liệu trả ra cho trang quản trị =====================

export function toInvoiceView(row) {
  if (!row) return null;
  return {
    status: row.status,
    orderCode: row.order_code,
    orderKey: row.order_key,
    pdfSha256: row.pdf_sha256,
    totalAmount: Number(row.total_amount),
    txHash: row.tx_hash,
    blockNumber: row.block_number === null ? null : Number(row.block_number),
    issuedAt: row.issued_at,
    revokeReason: row.revoke_reason,
    revokeTxHash: row.revoke_tx_hash,
    revokedAt: row.revoked_at,
    revokedBy: row.revoked_by,
    lastError: row.last_error,
    attempts: Number(row.attempts),
    createdAt: row.created_at,
    verifyUrl: verifyUrlOf(row.order_code),
  };
}

/** Khối "Blockchain" trong chi tiết đơn (admin): trạng thái + các nút được phép bấm */
export function toAdminBlockchainView(row, orderStatus) {
  const chain = getChainClient();
  return {
    invoice: toInvoiceView(row),
    chain: chainInfo(chain),
    canIssue: !row && orderStatus === 'COMPLETED', // phát hành bù cho đơn hoàn thành trước khi có 5B
    canRetry: row?.status === InvoiceStatus.PENDING,
    canRevoke: row?.status === InvoiceStatus.ISSUED,
  };
}

export const findInvoice = (db, orderId, options) => repo.findByOrderId(db, orderId, options);
export const findFrozenPdf = (db, orderId) => repo.findPdfFile(db, orderId);

// ===================== Xác thực công khai (không cần đăng nhập) =====================

/**
 * Tra cứu hóa đơn theo mã đơn. Đọc TRỰC TIẾP từ blockchain (không tin DB của cửa hàng),
 * chỉ lấy thêm mã giao dịch từ DB. KHÔNG trả thông tin cá nhân (tên, SĐT, địa chỉ, email, sản phẩm).
 */
export async function lookupPublic(orderCode) {
  const chain = getChainClient();
  const onChain = await chain.getInvoice(orderKeyOf(orderCode));
  const rows = await repo.findByOrderCode(pool, orderCode);
  const store = await getStoreInfo(pool);
  const base = { orderCode, storeName: store.name, ...chainInfo(chain) };

  if (!onChain.exists) {
    // Có trong DB nhưng chưa ghi lên chain -> báo "đang chờ ghi", không coi là hóa đơn hợp lệ
    const pending = rows.some((r) => r.status === InvoiceStatus.PENDING);
    return { ...base, status: pending ? 'PENDING' : 'NOT_FOUND' };
  }
  const row = rows.find((r) => r.pdf_sha256 === onChain.pdfHash);
  return {
    ...base,
    status: onChain.revokedAt ? 'REVOKED' : 'ISSUED',
    totalAmount: onChain.totalAmount,
    issuedAt: onChain.issuedAt,
    revokedAt: onChain.revokedAt,
    revokeReason: onChain.revokeReason,
    pdfSha256: onChain.pdfHash,
    txHash: row?.tx_hash ?? null,
    blockNumber: row?.block_number === null || row?.block_number === undefined ? null : Number(row.block_number),
    revokeTxHash: row?.revoke_tx_hash ?? null,
  };
}

/**
 * Xác thực 1 file PDF: trình duyệt tự băm SHA-256 (file KHÔNG gửi lên server), chỉ gửi mã băm.
 * - Có mã đơn (từ QR / người dùng nhập / OCR) -> hỏi contract verify(mã đơn, mã băm).
 * - Không có mã đơn -> tìm mã đơn theo mã băm trong DB, rồi vẫn hỏi contract để chắc chắn.
 * Kết quả: VALID | REVOKED | HASH_MISMATCH | PENDING | NOT_FOUND
 */
export async function verifyPublic({ orderCode, pdfSha256 }) {
  let code = orderCode;
  if (!code) {
    const row = await repo.findByPdfHash(pool, pdfSha256);
    if (!row) {
      const chain = getChainClient();
      return { orderCode: null, status: 'NOT_FOUND', uploadedSha256: pdfSha256, ...chainInfo(chain) };
    }
    code = row.order_code;
  }

  const info = await lookupPublic(code);
  if (info.status === 'PENDING' || info.status === 'NOT_FOUND') return { ...info, uploadedSha256: pdfSha256 };
  const status = await getChainClient().verify(orderKeyOf(code), pdfSha256);
  return { ...info, status, uploadedSha256: pdfSha256 };
}
