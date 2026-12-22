/** Nhãn + màu của vai trò / trạng thái tài khoản */
export const ROLE_META = {
  ADMIN: { label: 'Quản trị viên', tone: 'red' },
  STAFF: { label: 'Nhân viên', tone: 'blue' },
  USER: { label: 'Khách hàng', tone: 'slate' },
};

export const STATUS_META = {
  ACTIVE: { label: 'Hoạt động', tone: 'green' },
  DISABLED: { label: 'Đã khóa', tone: 'red' },
};

export const roleNamesOf = (user) => (user.roles ?? []).map((r) => r.name);

/** Vai trò chính để hiển thị / chọn trong form: ADMIN > STAFF > USER */
export const primaryRole = (user) => ['ADMIN', 'STAFF', 'USER'].find((r) => roleNamesOf(user).includes(r)) ?? 'USER';
