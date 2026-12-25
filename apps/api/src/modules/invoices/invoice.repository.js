/**
 * Bảng invoice_blockchain: hóa đơn bản chốt + trạng thái ghi lên blockchain của từng đơn.
 * order_id là BINARY(16) giống bảng orders -> UUID_TO_BIN / BIN_TO_UUID.
 */

const COLUMNS = `BIN_TO_UUID(order_id) AS order_id, order_code, order_key, pdf_sha256, total_amount, status,
  tx_hash, block_number, issued_at, revoke_reason, revoke_tx_hash, revoked_at, revoked_by, last_error,
  attempts, created_at, updated_at`;

export async function findByOrderId(db, orderId, { forUpdate = false } = {}) {
  const [rows] = await db.query(
    `SELECT ${COLUMNS} FROM invoice_blockchain WHERE order_id = UUID_TO_BIN(?)${forUpdate ? ' FOR UPDATE' : ''}`,
    [orderId],
  );
  return rows[0] ?? null;
}

/** Hóa đơn theo mã đơn (DH-XXXXXXXX). Có thể trùng mã (rất hiếm) -> trả về tất cả */
export async function findByOrderCode(db, orderCode) {
  const [rows] = await db.query(`SELECT ${COLUMNS} FROM invoice_blockchain WHERE order_code = ? ORDER BY created_at`, [orderCode]);
  return rows;
}

export async function findByPdfHash(db, pdfSha256) {
  const [rows] = await db.query(`SELECT ${COLUMNS} FROM invoice_blockchain WHERE pdf_sha256 = ? LIMIT 1`, [pdfSha256]);
  return rows[0] ?? null;
}

/** File PDF bản chốt (null nếu đơn chưa có hóa đơn bản chốt) */
export async function findPdfFile(db, orderId) {
  const [rows] = await db.query('SELECT pdf_file FROM invoice_blockchain WHERE order_id = UUID_TO_BIN(?)', [orderId]);
  return rows[0]?.pdf_file ?? null;
}

export async function insertInvoice(db, invoice) {
  await db.query(
    `INSERT INTO invoice_blockchain (order_id, order_code, order_key, pdf_sha256, pdf_file, total_amount, status)
     VALUES (UUID_TO_BIN(?), ?, ?, ?, ?, ?, 'PENDING')`,
    [invoice.orderId, invoice.orderCode, invoice.orderKey, invoice.pdfSha256, invoice.pdfFile, invoice.totalAmount],
  );
}

export async function markIssued(db, orderId, { txHash, blockNumber, issuedAt }) {
  await db.query(
    `UPDATE invoice_blockchain
     SET status = 'ISSUED', tx_hash = ?, block_number = ?, issued_at = ?, last_error = NULL, attempts = attempts + 1
     WHERE order_id = UUID_TO_BIN(?) AND status = 'PENDING'`,
    [txHash ?? null, blockNumber ?? null, issuedAt ?? null, orderId],
  );
}

export async function markIssueFailed(db, orderId, message) {
  await db.query(
    `UPDATE invoice_blockchain SET last_error = ?, attempts = attempts + 1
     WHERE order_id = UUID_TO_BIN(?) AND status = 'PENDING'`,
    [String(message).slice(0, 255), orderId],
  );
}

export async function markRevoked(db, orderId, { reason, txHash, revokedAt, revokedBy }) {
  await db.query(
    `UPDATE invoice_blockchain
     SET status = 'REVOKED', revoke_reason = ?, revoke_tx_hash = ?, revoked_at = ?, revoked_by = ?, last_error = NULL
     WHERE order_id = UUID_TO_BIN(?) AND status = 'ISSUED'`,
    [reason, txHash ?? null, revokedAt ?? null, revokedBy ?? null, orderId],
  );
}

export async function setLastError(db, orderId, message) {
  await db.query('UPDATE invoice_blockchain SET last_error = ? WHERE order_id = UUID_TO_BIN(?)', [
    message ? String(message).slice(0, 255) : null,
    orderId,
  ]);
}
