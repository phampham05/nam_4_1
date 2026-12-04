import { AppError } from '../../common/errors/app-error.js';
import { SYSTEM_PERMISSIONS, SYSTEM_ROLES } from '../../common/permissions.js';
import { mysqlErrorCode, pool, withTransaction } from '../../config/database.js';
import * as repo from './role.repository.js';

export function getRoles() {
  return repo.listRoles(pool);
}

/** Tạo mới hoặc cập nhật role (giống save() của JPA) kèm danh sách quyền */
export async function saveRole(input) {
  await withTransaction(async (conn) => {
    await repo.upsertRole(conn, input.name, input.description ?? null);
    await repo.setRolePermissions(conn, input.name, input.permissions ?? []);
  });
  return repo.findRole(pool, input.name);
}

export async function removeRole(name) {
  const roleName = name.trim().toUpperCase();
  if (SYSTEM_ROLES.includes(roleName)) {
    throw new AppError('UNAUTHORIZED', 'System roles cannot be deleted');
  }
  try {
    await withTransaction((conn) => repo.deleteRole(conn, roleName));
  } catch (err) {
    if (mysqlErrorCode(err) === 'ER_ROW_IS_REFERENCED_2') {
      throw new AppError('DATABASE_ERROR', 'Role is still assigned to users');
    }
    throw err;
  }
}

export function getPermissions() {
  return repo.listPermissions(pool);
}

export async function savePermission(input) {
  const description = input.description ?? null;
  await repo.upsertPermission(pool, input.name, description);
  return { name: input.name, description };
}

export async function removePermission(name) {
  const permissionName = name.trim().toUpperCase();
  if (SYSTEM_PERMISSIONS.includes(permissionName)) {
    throw new AppError('UNAUTHORIZED', 'System permissions cannot be deleted');
  }
  await withTransaction((conn) => repo.deletePermission(conn, permissionName));
}
