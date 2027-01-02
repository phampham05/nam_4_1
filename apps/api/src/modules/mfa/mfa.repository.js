/** Bảng user_mfa + mfa_recovery_code (migrations/011_mfa_totp.sql) */

export async function findMfa(db, userId, forUpdate = false) {
  const [rows] = await db.query(
    `SELECT user_id, secret_enc, pending_secret_enc, enabled_at, last_used_step, failed_attempts, locked_until
     FROM user_mfa WHERE user_id = ? LIMIT 1 ${forUpdate ? 'FOR UPDATE' : ''}`,
    [userId],
  );
  return rows[0] ?? null;
}

/** Bắt đầu cài: lưu khóa mới vào pending (chưa bật). Khóa đang dùng (nếu có) giữ nguyên. */
export async function savePendingSecret(db, userId, pendingSecretEnc) {
  await db.query(
    `INSERT INTO user_mfa (user_id, pending_secret_enc) VALUES (?, ?)
     ON DUPLICATE KEY UPDATE pending_secret_enc = VALUES(pending_secret_enc)`,
    [userId, pendingSecretEnc],
  );
}

/** Nhập đúng mã lần đầu -> chuyển pending thành khóa chính thức, bật 2FA */
export async function activateSecret(db, userId, lastUsedStep) {
  await db.query(
    `UPDATE user_mfa SET secret_enc = pending_secret_enc, pending_secret_enc = NULL, enabled_at = UTC_TIMESTAMP(6),
       last_used_step = ?, failed_attempts = 0, locked_until = NULL
     WHERE user_id = ? AND pending_secret_enc IS NOT NULL`,
    [lastUsedStep, userId],
  );
  await db.query('UPDATE `user` SET two_factor_enabled = 1 WHERE id = ?', [userId]);
}

export async function deleteMfa(db, userId) {
  await db.query('DELETE FROM mfa_recovery_code WHERE user_id = ?', [userId]);
  await db.query('DELETE FROM user_mfa WHERE user_id = ?', [userId]);
  await db.query('UPDATE `user` SET two_factor_enabled = 0 WHERE id = ?', [userId]);
}

export async function recordSuccess(db, userId, lastUsedStep) {
  await db.query(
    `UPDATE user_mfa SET failed_attempts = 0, locked_until = NULL,
       last_used_step = COALESCE(?, last_used_step) WHERE user_id = ?`,
    [lastUsedStep, userId],
  );
}

/** Sai mã: tăng bộ đếm, đủ maxAttempts thì khóa lockMinutes phút và đếm lại từ 0 */
export async function recordFailure(db, userId, { maxAttempts, lockMinutes }) {
  await db.query(
    `UPDATE user_mfa SET
       locked_until = IF(failed_attempts + 1 >= ?, UTC_TIMESTAMP(6) + INTERVAL ? MINUTE, locked_until),
       failed_attempts = IF(failed_attempts + 1 >= ?, 0, failed_attempts + 1)
     WHERE user_id = ?`,
    [maxAttempts, lockMinutes, maxAttempts, userId],
  );
}

export async function replaceRecoveryCodes(db, userId, codeHashes) {
  await db.query('DELETE FROM mfa_recovery_code WHERE user_id = ?', [userId]);
  if (codeHashes.length === 0) return;
  await db.query('INSERT INTO mfa_recovery_code (user_id, code_hash) VALUES ?', [codeHashes.map((h) => [userId, h])]);
}

/** Dùng 1 mã dự phòng: chỉ thành công nếu mã tồn tại và CHƯA dùng (đánh dấu đã dùng ngay trong câu UPDATE) */
export async function consumeRecoveryCode(db, userId, codeHash) {
  const [result] = await db.query(
    'UPDATE mfa_recovery_code SET used_at = UTC_TIMESTAMP(6) WHERE user_id = ? AND code_hash = ? AND used_at IS NULL',
    [userId, codeHash],
  );
  return result.affectedRows === 1;
}

export async function countUnusedRecoveryCodes(db, userId) {
  const [rows] = await db.query('SELECT COUNT(*) AS n FROM mfa_recovery_code WHERE user_id = ? AND used_at IS NULL', [userId]);
  return Number(rows[0].n);
}
