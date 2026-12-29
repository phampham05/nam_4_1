import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import LoginPage from '../../src/pages/LoginPage.jsx';

const auth = { status: 'anonymous', login: vi.fn() };
vi.mock('../../src/auth/AuthContext.jsx', () => ({ useAuth: () => auth }));

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>;
}

const renderLogin = (area, path) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path={path} element={<LoginPage area={area} />} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );

const submit = () => {
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'a@gmail.com' } });
  fireEvent.change(screen.getByLabelText(/^Mật khẩu/, { selector: 'input' }), { target: { value: 'Secret123' } });
  fireEvent.click(screen.getByRole('button', { name: 'Đăng nhập' }));
};

const apiError = (code) => Object.assign(new Error('x'), { code });

describe('Giai đoạn 7A - 2 trang đăng nhập riêng', () => {
  beforeEach(() => {
    auth.login.mockReset();
  });

  it('Trang khách: nhân viên bị chỉ sang trang đăng nhập quản trị (1036)', async () => {
    auth.login.mockRejectedValue(apiError(1036));
    renderLogin('shop', '/login');
    expect(screen.getByRole('heading', { name: 'Chào mừng trở lại' })).toBeInTheDocument();
    submit();
    expect(await screen.findByRole('link', { name: 'Đăng nhập quản trị' })).toHaveAttribute('href', '/admin/login');
  });

  it('Trang quản trị: khách bị từ chối (1035); nhân viên đăng nhập xong vào /admin', async () => {
    auth.login.mockRejectedValueOnce(apiError(1035));
    renderLogin('admin', '/admin/login');
    expect(screen.getByRole('heading', { name: 'Đăng nhập quản trị' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Đăng ký' })).not.toBeInTheDocument();
    submit();
    expect(await screen.findByRole('alert')).toHaveTextContent('không có quyền vào khu quản trị');

    auth.login.mockResolvedValueOnce({ email: 'staff@pp.vn' });
    fireEvent.click(screen.getByRole('button', { name: 'Đăng nhập' }));
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/admin'));
  });
});
