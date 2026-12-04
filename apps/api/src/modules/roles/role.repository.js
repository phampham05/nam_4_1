/**
 * Truy vấn bảng role, permission, role_permissions.
 * Kết quả trả ra dạng RoleView: { name, description, permissions: [{ name, description }] }
 */

/** Gom các dòng JOIN (role + permission) thành danh sách role, mỗi role có mảng permissions */
export function groupRoleRows(rows) {
  const roles = new Map();
  for (const row of rows) {
    let role = roles.get(row.role_name);
    if (!role) {
      role = { name: row.role_name, description: row.role_description, permissions: [] };
      roles.set(row.role_name, role);
    }
    if (row.perm_name) {
      role.permissions.push({ name: row.perm_name, description: row.perm_description });
    }
  }
  return [...roles.values()];
}

const ROLE_SELECT = `
  SELECT r.name AS role_name, r.description AS role_description,
         p.name AS perm_name, p.description AS perm_description
  FROM role r
  LEFT JOIN role_permissions rp ON rp.role_name = r.name
  LEFT JOIN permission p ON p.name = rp.permissions_name`;

export async function listRoles(db) {
  const [rows] = await db.query(`${ROLE_SELECT} ORDER BY r.name, p.name`);
  return groupRoleRows(rows);
}

export async function findRole(db, name) {
  const [rows] = await db.query(`${ROLE_SELECT} WHERE r.name = ? ORDER BY p.name`, [name]);
  return groupRoleRows(rows)[0] ?? null;
}

/** Lọc ra các tên role thực sự tồn tại (giống findAllById của JPA: bỏ qua tên không tồn tại) */
export async function findExistingRoleNames(db, names) {
  if (names.length === 0) return [];
  const [rows] = await db.query('SELECT name FROM role WHERE name IN (?)', [names]);
  return rows.map((r) => String(r.name));
}

export async function upsertRole(db, name, description) {
  await db.query(
    'INSERT INTO role (name, description) VALUES (?, ?) ON DUPLICATE KEY UPDATE description = ?',
    [name, description, description],
  );
}

export async function setRolePermissions(db, roleName, permissionNames) {
  await db.query('DELETE FROM role_permissions WHERE role_name = ?', [roleName]);
  if (permissionNames.length === 0) return;

  const [rows] = await db.query('SELECT name FROM permission WHERE name IN (?)', [permissionNames]);
  const existing = rows.map((r) => String(r.name));
  if (existing.length === 0) return;

  // VALUES ? với mảng 2 chiều -> mysql2 tự tạo (a, b), (c, d)...
  await db.query('INSERT INTO role_permissions (role_name, permissions_name) VALUES ?', [
    existing.map((perm) => [roleName, perm]),
  ]);
}

export async function deleteRole(db, name) {
  await db.query('DELETE FROM role_permissions WHERE role_name = ?', [name]);
  await db.query('DELETE FROM role WHERE name = ?', [name]);
}

// ----- Permission -----

export async function listPermissions(db) {
  const [rows] = await db.query('SELECT name, description FROM permission ORDER BY name');
  return rows.map((r) => ({ name: String(r.name), description: r.description ?? null }));
}

export async function upsertPermission(db, name, description) {
  await db.query(
    'INSERT INTO permission (name, description) VALUES (?, ?) ON DUPLICATE KEY UPDATE description = ?',
    [name, description, description],
  );
}

export async function deletePermission(db, name) {
  await db.query('DELETE FROM role_permissions WHERE permissions_name = ?', [name]);
  await db.query('DELETE FROM permission WHERE name = ?', [name]);
}
