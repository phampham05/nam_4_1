import crypto from 'node:crypto';
import { AppError } from '../../common/errors/app-error.js';
import { hashPassword, verifyPassword } from '../../common/password.js';
import { Role } from '../../common/permissions.js';
import { mysqlErrorCode, pool, withTransaction } from '../../config/database.js';
import { revokeAllRefreshTokensOfUser } from '../auth/refresh-token.repository.js';
import { findExistingRoleNames } from '../roles/role.repository.js';
import * as repo from './user.repository.js';

async function getUserOrThrow(id) {
  const user = await repo.findUserById(pool, id);
  if (!user) throw new AppError('USER_NOT_EXISTED');
  return user;
}

async function toView(user) {
  const [view] = await repo.toUserViews(pool, [user]);
  return view;
}

async function createUserInternal(input, requestedRoles) {
  const id = crypto.randomUUID();
  const passwordHash = await hashPassword(input.password);

  try {
    await withTransaction(async (conn) => {
      if (await repo.existsByEmail(conn, input.email)) throw new AppError('USER_EXISTED');

      await repo.insertUser(conn, {
        id,
        email: input.email,
        passwordHash,
        fullName: input.fullName ?? null,
        dob: input.dob ?? null,
      });

      // Không chọn role (hoặc role không tồn tại) -> mặc định USER, giống bản Java
      const roles = requestedRoles?.length ? await findExistingRoleNames(conn, requestedRoles) : [];
      await repo.setUserRoles(conn, id, roles.length ? roles : [Role.USER]);
    });
  } catch (err) {
    // 2 request đăng ký cùng email gửi đồng thời -> unique key của DB chặn lại
    if (mysqlErrorCode(err) === 'ER_DUP_ENTRY') throw new AppError('USER_EXISTED');
    throw err;
  }

  return toView(await getUserOrThrow(id));
}

/** Khách tự đăng ký: luôn là role USER */
export function registerUser(input) {
  return createUserInternal(input);
}

/** Admin tạo tài khoản: được chọn role */
export function createUser(input) {
  return createUserInternal(input, input.roles);
}

export async function getUsers() {
  return repo.toUserViews(pool, await repo.listUsers(pool));
}

export async function getUser(id) {
  return toView(await getUserOrThrow(id));
}

/** ABAC: người dùng chỉ xem/sửa được hồ sơ của CHÍNH MÌNH (id lấy từ token, không lấy từ URL) */
export async function getMyInfo(userId) {
  return toView(await getUserOrThrow(userId));
}

export async function updateMyInfo(userId, input) {
  await getUserOrThrow(userId);
  // null hoặc không gửi -> giữ nguyên giá trị cũ (giống bản Java)
  await repo.updateUserProfile(pool, userId, {
    fullName: input.fullName ?? undefined,
    phone: input.phone ?? undefined,
    address: input.address ?? undefined,
    bio: input.bio ?? undefined,
    twoFactorEnabled: input.twoFactorEnabled ?? undefined,
  });
  return toView(await getUserOrThrow(userId));
}

/** Đổi mật khẩu xong -> thu hồi mọi refresh token (đăng xuất khỏi các thiết bị khác) */
export async function changePassword(userId, input) {
  const user = await getUserOrThrow(userId);
  if (!(await verifyPassword(input.currentPassword, user.password))) {
    throw new AppError('INVALID_CURRENT_PASSWORD');
  }
  const newHash = await hashPassword(input.newPassword);
  await withTransaction(async (conn) => {
    await repo.updatePassword(conn, userId, newHash);
    await revokeAllRefreshTokensOfUser(conn, userId);
  });
}

/** Admin sửa user. ABAC: admin không thể tự gỡ quyền ADMIN của chính mình (tránh tự khóa hệ thống). */
export async function updateUser(actorId, id, input) {
  await getUserOrThrow(id);
  const passwordHash = input.password ? await hashPassword(input.password) : null;

  await withTransaction(async (conn) => {
    await repo.updateUserProfile(conn, id, {
      fullName: input.fullName ?? undefined,
      phone: input.phone ?? undefined,
      address: input.address ?? undefined,
    });
    if (passwordHash) {
      await repo.updatePassword(conn, id, passwordHash);
      await revokeAllRefreshTokensOfUser(conn, id); // đổi mật khẩu -> đăng xuất các phiên cũ
    }
    if (input.roles !== undefined) {
      const roles = await findExistingRoleNames(conn, input.roles);
      if (actorId === id && !roles.includes(Role.ADMIN)) {
        throw new AppError('UNAUTHORIZED', 'You cannot remove your own ADMIN role');
      }
      await repo.setUserRoles(conn, id, roles);
    }
  });

  return toView(await getUserOrThrow(id));
}

/** Admin khóa/mở khóa user. ABAC: không thể tự khóa chính mình. */
export async function updateUserStatus(actorId, id, input) {
  await getUserOrThrow(id);
  if (actorId === id) throw new AppError('UNAUTHORIZED', 'You cannot change your own status');

  await withTransaction(async (conn) => {
    await repo.updateStatus(conn, id, input.status);
    if (input.status === 'DISABLED') await revokeAllRefreshTokensOfUser(conn, id);
  });
  return toView(await getUserOrThrow(id));
}

/** Admin xóa user. ABAC: không thể tự xóa chính mình. */
export async function deleteUser(actorId, id) {
  await getUserOrThrow(id);
  if (actorId === id) throw new AppError('UNAUTHORIZED', 'You cannot delete your own account');

  try {
    await withTransaction((conn) => repo.deleteUserById(conn, id));
  } catch (err) {
    if (mysqlErrorCode(err) === 'ER_ROW_IS_REFERENCED_2') {
      throw new AppError(
        'DATABASE_ERROR',
        'User has related data (orders, reviews, cart). Disable the account instead of deleting it.',
      );
    }
    throw err;
  }
}
