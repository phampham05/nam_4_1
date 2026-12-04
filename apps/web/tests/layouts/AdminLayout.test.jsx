import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AdminLayout from '../../src/layouts/AdminLayout.jsx';

// Giả lập người dùng đã đăng nhập
vi.mock('../../src/auth/AuthContext.jsx', () => ({
  useAuth: () => ({ user: { email: 'admin@admin.com', fullName: 'Admin', roles: [{ name: 'ADMIN' }] }, logout: vi.fn() }),
}));

const renderLayout = () =>
  render(
    <MemoryRouter initialEntries={['/admin/books']}>
      <AdminLayout />
    </MemoryRouter>,
  );

describe('Khung trang quản trị', () => {
  beforeEach(() => {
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
});
