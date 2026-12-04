import { groupRoleRows } from '../roles/role.repository.js';

/**
 * Truy vấn bảng `user` và `user_roles`.
 * Dòng đọc từ DB (UserRow) có chứa password hash -> KHÔNG BAO GIỜ trả trực tiếp ra API,
 * luôn chuyển qua toUserView() trước.
 */

// two_factor_enabled là kiểu bit(1) -> CAST sang số để đọc dễ dàng
const USER_COLUMNS = `id, email, password, full_name, dob, phone, address, bio,
  CAST(two_factor_enabled AS UNSIGNED) AS two_factor_enabled, status`;

export async function findUserByEmail(db, email) {
  const [rows] = await db.query(`SELECT ${USER_COLUMNS} FROM \`user\` WHERE email = ? LIMIT 1`, [email]);
  return rows[0] ?? null;
}

export async function findUserById(db, id) {
  const [rows] = await db.query(`SELECT ${USER_COLUMNS} FROM \`user\` WHERE id = ? LIMIT 1`, [id]);
  return rows[0] ?? null;
}

export async function listUsers(db) {
  const [rows] = await db.query(`SELECT ${USER_COLUMNS} FROM \`user\` ORDER BY email`);
  return rows;
}

export async function existsByEmail(db, email) {
  const [rows] = await db.query('SELECT 1 FROM `user` WHERE email = ? LIMIT 1', [email]);
  return rows.length > 0;
}

export async function insertUser(db, { id, email, passwordHash, fullName, dob }) {
  await db.query(
    `INSERT INTO \`user\` (id, email, password, full_name, dob, status, bio, two_factor_enabled)
     VALUES (?, ?, ?, ?, ?, 'ACTIVE', NULL, 0)`,
    [id, email, passwordHash, fullName, dob],
  );
}

export async function setUserRoles(db, userId, roleNames) {
  await db.query('DELETE FROM user_roles WHERE user_id = ?', [userId]);
  if (roleNames.length === 0) return;
  await db.query('INSERT INTO user_roles (user_id, roles_name) VALUES ?', [
    roleNames.map((role) => [userId, role]),
  ]);
}

/**
 * Cập nhật hồ sơ. Tên cột lấy từ danh sách CỐ ĐỊNH bên dưới (không lấy từ dữ liệu người dùng)
 * -> không thể chèn SQL qua tên field.
 */
const PROFILE_COLUMNS = Object.freeze({
  fullName: 'full_name',
  phone: 'phone',
  address: 'address',
  bio: 'bio',
  twoFactorEnabled: 'two_factor_enabled',
});

export async function updateUserProfile(db, id, changes) {
  const sets = [];
  const params = [];
  for (const [field, column] of Object.entries(PROFILE_COLUMNS)) {
    const value = changes[field];
    if (value === undefined) continue;
    sets.push(`${column} = ?`);
    params.push(typeof value === 'boolean' ? (value ? 1 : 0) : value);
  }
  if (sets.length === 0) return;
  params.push(id);
  await db.query(`UPDATE \`user\` SET ${sets.join(', ')} WHERE id = ?`, params);
}

export async function updatePassword(db, id, passwordHash) {
  await db.query('UPDATE `user` SET password = ? WHERE id = ?', [passwordHash, id]);
}

export async function updateStatus(db, id, status) {
  await db.query('UPDATE `user` SET status = ? WHERE id = ?', [status, id]);
}

export async function deleteUserById(db, id) {
  await db.query('DELETE FROM refresh_token WHERE user_id = ?', [id]);
  await db.query('DELETE FROM user_roles WHERE user_id = ?', [id]);
  await db.query('DELETE FROM `user` WHERE id = ?', [id]);
}

/** Lấy role + permission của nhiều user trong 1 câu truy vấn (tránh lỗi N+1 query) */
export async function loadRolesForUsers(db, userIds) {
  const result = new Map();
  if (userIds.length === 0) return result;

  const [rows] = await db.query(
    `SELECT ur.user_id, r.name AS role_name, r.description AS role_description,
            p.name AS perm_name, p.description AS perm_description
     FROM user_roles ur
     JOIN role r ON r.name = ur.roles_name
     LEFT JOIN role_permissions rp ON rp.role_name = r.name
     LEFT JOIN permission p ON p.name = rp.permissions_name
     WHERE ur.user_id IN (?)
     ORDER BY r.name, p.name`,
    [userIds],
  );

  const byUser = new Map();
  for (const row of rows) {
    const key = String(row.user_id);
    byUser.set(key, [...(byUser.get(key) ?? []), row]);
  }
  for (const [userId, userRows] of byUser) result.set(userId, groupRoleRows(userRows));
  return result;
}

/** Dữ liệu trả ra API - cùng cấu trúc với UserResponse.java (KHÔNG có password) */
export function toUserView(row, roles) {
  return {
    id: row.id,
    email: row.email,
    fullName: row.full_name,
    dob: row.dob,
    phone: row.phone,
    address: row.address,
    bio: row.bio,
    twoFactorEnabled: row.two_factor_enabled === null ? null : Number(row.two_factor_enabled) === 1,
    status: row.status ?? 'ACTIVE', // dữ liệu cũ có status NULL -> coi là ACTIVE (giống bản Java)
    roles,
  };
}

export async function toUserViews(db, rows) {
  const rolesByUser = await loadRolesForUsers(
    db,
    rows.map((r) => r.id),
  );
  return rows.map((row) => toUserView(row, rolesByUser.get(row.id) ?? []));
}
