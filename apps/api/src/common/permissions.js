/**
 * RBAC: danh sách quyền (permission) và vai trò (role) của hệ thống.
 * Dữ liệu tương ứng được seed vào DB bởi migrations/002_rbac_seed.sql.
 */
export const Permission = Object.freeze({
  BOOK_MANAGE: 'BOOK_MANAGE',
  ORDER_MANAGE: 'ORDER_MANAGE',
  REVIEW_MANAGE: 'REVIEW_MANAGE',
  CONTACT_MANAGE: 'CONTACT_MANAGE',
  USER_MANAGE: 'USER_MANAGE',
  ROLE_MANAGE: 'ROLE_MANAGE',
  SETTINGS_MANAGE: 'SETTINGS_MANAGE',
  DASHBOARD_VIEW: 'DASHBOARD_VIEW',
  INVOICE_REVOKE: 'INVOICE_REVOKE', // migration 008: chỉ ADMIN (least privilege)
});

export const Role = Object.freeze({
  ADMIN: 'ADMIN',
  STAFF: 'STAFF',
  USER: 'USER',
});

/** Vai trò và quyền mặc định của hệ thống: không cho phép xóa qua API */
export const SYSTEM_ROLES = Object.freeze(Object.values(Role));
export const SYSTEM_PERMISSIONS = Object.freeze(Object.values(Permission));
