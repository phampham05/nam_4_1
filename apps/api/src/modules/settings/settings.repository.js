/** Bảng `system_settings`: chỉ có 1 dòng, id = 1 */

const SETTINGS_ID = 1;
const bitToBool = (value) => (Buffer.isBuffer(value) ? value[0] === 1 : Boolean(value));

export async function getSettings(db) {
  const [rows] = await db.query(
    'SELECT store_name, office_address, support_phone, new_review, periodic_email, stock_alert, eth_vnd_rate FROM system_settings WHERE id = ?',
    [SETTINGS_ID],
  );
  const row = rows[0];
  if (!row) return null;
  return {
    storeName: row.store_name,
    officeAddress: row.office_address,
    supportPhone: row.support_phone,
    newReview: bitToBool(row.new_review),
    periodicEmail: bitToBool(row.periodic_email),
    stockAlert: bitToBool(row.stock_alert),
    ethVndRate: Number(row.eth_vnd_rate), // 7D: tỉ giá demo 1 ETH = ? VND
  };
}

/** Ghi đè toàn bộ cài đặt; chưa có dòng id = 1 thì tạo mới */
export async function saveSettings(db, s) {
  await db.query(
    `INSERT INTO system_settings (id, store_name, office_address, support_phone, new_review, periodic_email, stock_alert, eth_vnd_rate)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE store_name = VALUES(store_name), office_address = VALUES(office_address),
       support_phone = VALUES(support_phone), new_review = VALUES(new_review),
       periodic_email = VALUES(periodic_email), stock_alert = VALUES(stock_alert), eth_vnd_rate = VALUES(eth_vnd_rate)`,
    [
      SETTINGS_ID,
      s.storeName,
      s.officeAddress,
      s.supportPhone,
      s.newReview ? 1 : 0,
      s.periodicEmail ? 1 : 0,
      s.stockAlert ? 1 : 0,
      s.ethVndRate,
    ],
  );
}
