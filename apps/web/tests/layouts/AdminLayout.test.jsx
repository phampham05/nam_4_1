import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AdminLayout from '../../src/layouts/AdminLayout.jsx';

// Giả lập người dùng đã đăng nhập; `granted` = các quyền đang có (đổi trong từng test)
let granted = ['BOOK_MANAGE', 'ORDER_MANAGE'];
vi.mock('../../src/auth/AuthContext.jsx', () => ({
  useAuth: () => ({
    user: { email: 'admin@admin.com', fullName: 'Admin', roles: [{ name: 'ADMIN' }] },
    logout: vi.fn(),
    hasPermission: (permission) => granted.includes(permission),
  }),
}));

const renderLayout = (path = '/admin/books') =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <AdminLayout />
    </MemoryRouter>,
  );

describe('Khung trang quản trị', () => {
  beforeEach(() => {
    granted = ['BOOK_MANAGE', 'ORDER_MANAGE'];
    window.localStorage.clear();
    window.innerWidth = 1440; // màn hình rộng (jsdom mặc định 1024)
  });

  it('Thu gọn / mở rộng menu bên trái và ghi nhớ lựa chọn', () => {
    renderLayout();
    expect(screen.getByText('Quản lý kho', { selector: 'p' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Thu gọn menu' }));
    expect(screen.queryByText('Quản lý kho', { selector: 'p' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Sách' })).toBeInTheDocument(); // vẫn bấm được bằng icon
    expect(window.localStorage.getItem('np.admin.sidebarCollapsed')).toBe('1');

    fireEvent.click(screen.getByRole('button', { name: 'Mở rộng menu' }));
    expect(screen.getByText('Quản lý kho', { selector: 'p' })).toBeInTheDocument();
    expect(window.localStorage.getItem('np.admin.sidebarCollapsed')).toBe('0');
  });

  it('Mở lại trang -> giữ trạng thái menu đã thu gọn', () => {
    window.localStorage.setItem('np.admin.sidebarCollapsed', '1');
    renderLayout();
    expect(screen.getByRole('button', { name: 'Mở rộng menu' })).toBeInTheDocument();
  });

  it('Màn hình nhỏ (< 1280px) và chưa chọn lần nào -> tự thu gọn menu', () => {
    window.innerWidth = 1200;
    renderLayout();
    expect(screen.getByRole('button', { name: 'Mở rộng menu' })).toBeInTheDocument();
  });

  it('Menu chỉ hiện mục mà tài khoản có quyền', () => {
    renderLayout();
    expect(screen.getByRole('link', { name: 'Đơn hàng' })).toBeInTheDocument();
    window.localStorage.clear();
  });

  it('Không có quyền ORDER_MANAGE -> ẩn nhóm "Bán hàng"', () => {
    granted = ['BOOK_MANAGE'];
    renderLayout();
    expect(screen.queryByRole('link', { name: 'Đơn hàng' })).not.toBeInTheDocument();
    expect(screen.queryByText('Bán hàng', { selector: 'p' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Sách' })).toBeInTheDocument();
  });

  it('Đang ở trang Đơn hàng -> ô tìm nhanh trên cùng tìm đơn hàng', () => {
    renderLayout('/admin/orders');
    expect(screen.getByRole('textbox', { name: 'Tìm đơn nhanh' })).toBeInTheDocument();
    expect(screen.getByText('Đơn hàng', { selector: 'nav[aria-label="Breadcrumb"] span' })).toBeInTheDocument();
  });
});
