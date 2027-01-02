import QRCode from 'qrcode';
import { AppError } from '../../common/errors/app-error.js';
import { verifyPassword } from '../../common/password.js';
import { pool, withTransaction } from '../../config/database.js';
import { env } from '../../config/env.js';
import { findUserById, loadRolesForUsers } from '../users/user.repository.js';
import * as repo from './mfa.repository.js';
import { generateRecoveryCodes, hashRecoveryCode, normalizeRecoveryCode } from './recovery-codes.js';
import { openSecret, sealSecret } from './secret-box.js';
import { generateSecret, otpauthUrl, verifyTotp } from './totp.js';

/**
 * Xác thực 2 lớp (2FA) bằng TOTP - Giai đoạn 6B.
 * - ADMIN: BẮT BUỘC (phải cài ở lần đăng nhập đầu tiên, không tự tắt được)
 * - STAFF và khách hàng: tự bật / tắt
 * - Nhập sai 5 lần liên tiếp -> khóa nhập mã 15 phút
 */
export const MAX_FAILED_ATTEMPTS = 5;
export const LOCK_MINUTES = 15;

export const isAdminRoles = (roles) => roles.some((role) => role.name === 'ADMIN');

/** Tài khoản có vai trò ADMIN -> bắt buộc 2FA */
export async function isMfaRequired(db, userId) {
  return isAdminRoles((await loadRolesForUsers(db, [userId])).get(userId) ?? []);
}

export async function isMfaEnabled(db, userId) {
  return Boolean((await repo.findMfa(db, userId))?.secret_enc);
}

const isLocked = (row) => row?.locked_until && new Date(row.locked_until).getTime() > Date.now();

export async function getStatus(userId) {
  const row = await repo.findMfa(pool, userId);
  const enabled = Boolean(row?.secret_enc);
  return {
    enabled,
    required: await isMfaRequired(pool, userId),
    enabledAt: enabled ? row.enabled_at : null,
    recoveryCodesLeft: enabled ? await repo.countUnusedRecoveryCodes(pool, userId) : 0,
  };
}

/**
 * Bước 1 khi cài: tạo khóa bí mật mới (lưu tạm ở pending_secret_enc) và mã QR để quét bằng Google Authenticator.
 * Gọi lại nhiều lần -> mỗi lần 1 khóa mới, khóa cũ chưa xác nhận bị thay.
 */
export async function startSetup(userId) {
  const user = await findUserById(pool, userId);
  if (!user) throw new AppError('UNAUTHENTICATED');
  if (await isMfaEnabled(pool, userId)) throw new AppError('MFA_ALREADY_ENABLED');

  const secret = generateSecret();
  await repo.savePendingSecret(pool, userId, sealSecret(secret));
  const url = otpauthUrl({ issuer: env.MFA_ISSUER, account: user.email, secret });
  return {
    secret, // hiện cho người dùng nhập tay nếu không quét được QR
    otpauthUrl: url,
    qrDataUrl: await QRCode.toDataURL(url, { margin: 1, width: 220 }),
  };
}

/**
 * Chạy `work(conn, row)` trong transaction có khóa dòng user_mfa (FOR UPDATE) -> 2 request cùng lúc
 * không dùng được cùng 1 mã. `work` trả { ok: true, ... } hoặc { ok: false, reason }.
 * Sai mã thì ghi nhận lần sai TRƯỚC khi commit, rồi mới ném lỗi (để bộ đếm không bị rollback).
 */
async function withMfaRow(userId, work) {
  const outcome = await withTransaction(async (conn) => {
    const row = await repo.findMfa(conn, userId, true);
    if (isLocked(row)) return { ok: false, reason: 'MFA_LOCKED' };
    const result = await work(conn, row);
    if (!result.ok && result.reason === 'MFA_INVALID_CODE' && row) {
      await repo.recordFailure(conn, userId, { maxAttempts: MAX_FAILED_ATTEMPTS, lockMinutes: LOCK_MINUTES });
    }
    return result;
  });
  if (!outcome.ok) throw new AppError(outcome.reason);
  return outcome;
}

async function issueRecoveryCodes(db, userId) {
  const codes = generateRecoveryCodes();
  await repo.replaceRecoveryCodes(db, userId, codes.map(hashRecoveryCode));
  return codes;
}

/** Bước 2 khi cài: nhập đúng mã 6 số từ ứng dụng -> bật 2FA, trả 10 mã dự phòng (chỉ hiện 1 lần) */
export async function confirmSetup(userId, code) {
  const { recoveryCodes } = await withMfaRow(userId, async (conn, row) => {
    if (row?.secret_enc) return { ok: false, reason: 'MFA_ALREADY_ENABLED' };
    if (!row?.pending_secret_enc) return { ok: false, reason: 'MFA_SETUP_NOT_STARTED' };

    const step = verifyTotp(openSecret(row.pending_secret_enc), code);
    if (step === null) return { ok: false, reason: 'MFA_INVALID_CODE' };

    await repo.activateSecret(conn, userId, step);
    return { ok: true, recoveryCodes: await issueRecoveryCodes(conn, userId) };
  });
  return { recoveryCodes };
}

/**
 * Kiểm tra yếu tố thứ 2: mã 6 số (code) HOẶC 1 mã dự phòng (recoveryCode).
 * Mã 6 số đã dùng thì không dùng lại được; mã dự phòng dùng xong bị đánh dấu đã dùng.
 */
export async function verifySecondFactor(userId, { code, recoveryCode }) {
  return withMfaRow(userId, async (conn, row) => {
    if (!row?.secret_enc) return { ok: false, reason: 'MFA_NOT_ENABLED' };

    if (code) {
      const step = verifyTotp(openSecret(row.secret_enc), code, {
        lastStep: row.last_used_step === null ? null : Number(row.last_used_step),
      });
      if (step === null) return { ok: false, reason: 'MFA_INVALID_CODE' };
      await repo.recordSuccess(conn, userId, step);
      return { ok: true, method: 'totp' };
    }

    if (recoveryCode && normalizeRecoveryCode(recoveryCode).length === 10) {
      if (!(await repo.consumeRecoveryCode(conn, userId, hashRecoveryCode(recoveryCode)))) {
        return { ok: false, reason: 'MFA_INVALID_CODE' };
      }
      await repo.recordSuccess(conn, userId, null);
      return { ok: true, method: 'recovery' };
    }
    return { ok: false, reason: 'MFA_INVALID_CODE' };
  });
}

/** Tắt 2FA: cần mật khẩu + mã 6 số (hoặc mã dự phòng). ADMIN không được tắt. */
export async function disable(userId, { password, code, recoveryCode }) {
  if (await isMfaRequired(pool, userId)) throw new AppError('MFA_REQUIRED_FOR_ADMIN');
  const user = await findUserById(pool, userId);
  if (!user || !(await verifyPassword(password, user.password))) throw new AppError('INVALID_CURRENT_PASSWORD');

  await verifySecondFactor(userId, { code, recoveryCode });
  await repo.deleteMfa(pool, userId);
}

/** Tạo lại 10 mã dự phòng (mã cũ hết hiệu lực). Cần mã 6 số đúng. */
export async function regenerateRecoveryCodes(userId, code) {
  await verifySecondFactor(userId, { code });
  return { recoveryCodes: await issueRecoveryCodes(pool, userId) };
}

/** Dùng cho script `npm run mfa:reset` (khi ADMIN mất điện thoại và hết mã dự phòng) */
export async function resetByUserId(db, userId) {
  await repo.deleteMfa(db, userId);
}
