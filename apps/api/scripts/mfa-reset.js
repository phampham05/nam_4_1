/**
 * Gỡ 2FA của 1 tài khoản (khi mất điện thoại VÀ đã hết mã dự phòng). Chỉ chạy được trên máy chủ có quyền vào DB.
 *   npm run mfa:reset -- admin@admin.com
 * Sau khi gỡ: mọi phiên đăng nhập của tài khoản bị thu hồi. ADMIN đăng nhập lại sẽ phải cài 2FA mới.
 */
import { closeDatabase, pool } from '../src/config/database.js';
import { revokeAllRefreshTokensOfUser } from '../src/modules/auth/refresh-token.repository.js';
import { resetByUserId } from '../src/modules/mfa/mfa.service.js';
import { findUserByEmail } from '../src/modules/users/user.repository.js';

const email = process.argv[2]?.trim().toLowerCase();
if (!email) {
  console.error('Cách dùng: npm run mfa:reset -- <email>');
  process.exit(1);
}

try {
  const user = await findUserByEmail(pool, email);
  if (!user) {
    console.error(`Không tìm thấy tài khoản ${email}`);
    process.exitCode = 1;
  } else {
    await resetByUserId(pool, user.id);
    await revokeAllRefreshTokensOfUser(pool, user.id);
    console.log(`Đã gỡ 2FA và đăng xuất mọi phiên của ${email}.`);
  }
} finally {
  await closeDatabase();
}
