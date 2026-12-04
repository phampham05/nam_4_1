/** Bảng invalidated_token (có sẵn từ bản Java): danh sách access token đã đăng xuất */

export async function isTokenInvalidated(db, jti) {
  const [rows] = await db.query('SELECT 1 FROM invalidated_token WHERE id = ? LIMIT 1', [jti]);
  return rows.length > 0;
}

export async function invalidateToken(db, jti, expiresAt) {
  await db.query('INSERT IGNORE INTO invalidated_token (id, expiry_time) VALUES (?, ?)', [jti, expiresAt]);
}

/** Dọn các token đã hết hạn (không cần giữ trong blacklist nữa) */
export async function purgeExpiredInvalidatedTokens(db) {
  await db.query('DELETE FROM invalidated_token WHERE expiry_time < UTC_TIMESTAMP(6)');
}
