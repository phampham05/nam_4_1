/** Bảng refresh_token (mới, tạo bởi migrations/001_refresh_token.sql) */

export async function insertRefreshToken(db, { id, userId, tokenHash, expiresAt, userAgent }) {
  await db.query(
    `INSERT INTO refresh_token (id, user_id, token_hash, expires_at, user_agent)
     VALUES (?, ?, ?, ?, ?)`,
    [id, userId, tokenHash, expiresAt, userAgent],
  );
}

/** forUpdate = true: khóa dòng trong transaction, tránh 2 request refresh cùng lúc dùng chung 1 token */
export async function findRefreshTokenByHash(db, tokenHash, forUpdate = false) {
  const [rows] = await db.query(
    `SELECT id, user_id, expires_at, revoked_at FROM refresh_token
     WHERE token_hash = ? LIMIT 1 ${forUpdate ? 'FOR UPDATE' : ''}`,
    [tokenHash],
  );
  return rows[0] ?? null;
}

export async function revokeRefreshToken(db, id, replacedBy) {
  await db.query(
    `UPDATE refresh_token SET revoked_at = UTC_TIMESTAMP(6), replaced_by = ?
     WHERE id = ? AND revoked_at IS NULL`,
    [replacedBy, id],
  );
}

export async function revokeAllRefreshTokensOfUser(db, userId) {
  await db.query(
    'UPDATE refresh_token SET revoked_at = UTC_TIMESTAMP(6) WHERE user_id = ? AND revoked_at IS NULL',
    [userId],
  );
}
