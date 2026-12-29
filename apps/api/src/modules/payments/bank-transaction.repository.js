/**
 * Bảng `bank_transaction` (migration 009): mọi giao dịch ngân hàng SePay báo về.
 */

const COLUMNS = `t.id, t.provider, t.provider_txn_id, t.gateway, t.account_number, t.transfer_type, t.amount, t.content,
  t.reference_code, DATE_FORMAT(t.transaction_time, '%Y-%m-%d %H:%i:%s') AS transaction_time,
  BIN_TO_UUID(t.order_id) AS order_id, t.order_code, t.result, t.received_at, o.status AS order_status,
  o.payment_status AS order_payment_status, o.total_price AS order_total`;

export async function existsProviderTxn(db, provider, providerTxnId) {
  const [rows] = await db.query('SELECT 1 FROM bank_transaction WHERE provider = ? AND provider_txn_id = ? LIMIT 1', [
    provider,
    providerTxnId,
  ]);
  return rows.length > 0;
}

/**
 * Đơn CHUYỂN KHOẢN có id bắt đầu bằng 8 ký tự hex của mã đơn.
 * Tìm theo khoảng giá trị của khóa chính (dùng được index) thay vì HEX(id) LIKE ...
 */
export async function findBankTransferOrdersByHexPrefix(db, hex8) {
  const [rows] = await db.query(
    `SELECT BIN_TO_UUID(id) AS id FROM orders
     WHERE id BETWEEN UNHEX(CONCAT(?, '000000000000000000000000')) AND UNHEX(CONCAT(?, 'FFFFFFFFFFFFFFFFFFFFFFFF'))
       AND payment_method = 'BANK_TRANSFER'
     LIMIT 2`,
    [hex8, hex8],
  );
  return rows.map((r) => r.id);
}

export async function insertBankTransaction(db, txn) {
  await db.query(
    `INSERT INTO bank_transaction (provider, provider_txn_id, gateway, account_number, transfer_type, amount, content,
       reference_code, transaction_time, order_id, order_code, result, payload)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, IF(? IS NULL, NULL, UUID_TO_BIN(?)), ?, ?, ?)`,
    [
      txn.provider,
      txn.providerTxnId,
      txn.gateway,
      txn.accountNumber,
      txn.transferType,
      txn.amount,
      txn.content,
      txn.referenceCode,
      txn.transactionTime,
      txn.orderId,
      txn.orderId,
      txn.orderCode,
      txn.result,
      JSON.stringify(txn.payload ?? null),
    ],
  );
}

export async function listBankTransactions(db, { result, q, page, size }) {
  const where = [];
  const params = [];
  if (result) {
    where.push('t.result = ?');
    params.push(result);
  }
  if (q) {
    where.push('(t.content LIKE ? OR t.order_code LIKE ? OR t.reference_code LIKE ?)');
    const like = `%${q.replace(/[\\%_]/g, '\\$&')}%`;
    params.push(like, like, like);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const [[{ total }]] = await db.query(`SELECT COUNT(*) AS total FROM bank_transaction t ${whereSql}`, params);
  const [rows] = await db.query(
    `SELECT ${COLUMNS} FROM bank_transaction t LEFT JOIN orders o ON o.id = t.order_id ${whereSql}
     ORDER BY t.received_at DESC, t.id DESC LIMIT ? OFFSET ?`,
    [...params, size, page * size],
  );
  return { rows, total: Number(total) };
}
