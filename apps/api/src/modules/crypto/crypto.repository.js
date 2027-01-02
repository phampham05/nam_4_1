/** Bảng `crypto_payment` (migration 010): mỗi đơn CRYPTO_ETH có 1 dòng */

const COLUMNS = `BIN_TO_UUID(order_id) AS order_id, order_key, chain_id, contract_address, status, eth_vnd_rate, amount_wei,
  payer_address, quote_expires_at, pay_tx_hash, paid_at, release_tx_hash, refund_tx_hash, refund_reason, last_error, updated_at`;

export async function findByOrderId(db, orderId, { forUpdate = false } = {}) {
  const [rows] = await db.query(
    `SELECT ${COLUMNS} FROM crypto_payment WHERE order_id = UUID_TO_BIN(?)${forUpdate ? ' FOR UPDATE' : ''}`,
    [orderId],
  );
  return rows[0] ?? null;
}

export async function findByOrderIds(db, orderIds) {
  const map = new Map();
  if (orderIds.length === 0) return map;
  const [rows] = await db.query(
    `SELECT ${COLUMNS} FROM crypto_payment WHERE order_id IN (${orderIds.map(() => 'UUID_TO_BIN(?)').join(', ')})`,
    orderIds,
  );
  for (const row of rows) map.set(row.order_id, row);
  return map;
}

/** Báo giá mới (hoặc báo giá lại khi hết hạn / đổi ví) - chỉ khi chưa trả tiền */
export async function upsertQuote(db, q) {
  await db.query(
    `INSERT INTO crypto_payment (order_id, order_key, chain_id, contract_address, status, eth_vnd_rate, amount_wei,
       payer_address, quote_expires_at)
     VALUES (UUID_TO_BIN(?), ?, ?, ?, 'QUOTED', ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE chain_id = VALUES(chain_id), contract_address = VALUES(contract_address),
       eth_vnd_rate = VALUES(eth_vnd_rate), amount_wei = VALUES(amount_wei), payer_address = VALUES(payer_address),
       quote_expires_at = VALUES(quote_expires_at), last_error = NULL`,
    [q.orderId, q.orderKey, q.chainId, q.contractAddress, q.ethVndRate, q.amountWei, q.payer, q.expiresAt],
  );
}

/** Cập nhật các cột được truyền (bỏ qua undefined) */
export async function updatePayment(db, orderId, fields) {
  const map = {
    status: 'status',
    payer: 'payer_address',
    amountWei: 'amount_wei',
    payTxHash: 'pay_tx_hash',
    paidAt: 'paid_at',
    releaseTxHash: 'release_tx_hash',
    refundTxHash: 'refund_tx_hash',
    refundReason: 'refund_reason',
    lastError: 'last_error',
  };
  const sets = [];
  const params = [];
  for (const [key, column] of Object.entries(map)) {
    if (fields[key] === undefined) continue;
    sets.push(`${column} = ?`);
    params.push(fields[key]);
  }
  if (sets.length === 0) return;
  await db.query(`UPDATE crypto_payment SET ${sets.join(', ')} WHERE order_id = UUID_TO_BIN(?)`, [...params, orderId]);
}
