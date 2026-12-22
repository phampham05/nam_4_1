import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../../src/components/Toast.jsx';
import UsersPage from '../../src/features/users/UsersPage.jsx';
import { usersApi } from '../../src/features/users/usersApi.js';

vi.mock('../../src/features/users/usersApi.js', () => ({
  usersApi: { list: vi.fn(), roles: vi.fn(), create: vi.fn(), update: vi.fn(), setStatus: vi.fn(), remove: vi.fn() },
}));
vi.mock('../../src/auth/AuthContext.jsx', () => ({ useAuth: () => ({ user: { id: 'u-admin' } }) }));

const role = (name) => ({ name, permissions: [] });
const ADMIN = { id: 'u-admin', email: 'admin@gmail.com', fullName: 'Quản Trị', phone: null, address: null, status: 'ACTIVE', roles: [role('ADMIN')] };
const STAFF = { id: 'u-staff', email: 'staff@gmail.com', fullName: 'Nhân Viên', phone: '0901234567', address: null, status: 'ACTIVE', roles: [role('STAFF')] };
const KHACH = { id: 'u-khach', email: 'khach@gmail.com', fullName: 'Khách Hàng', phone: null, address: 'Hà Nội', status: 'DISABLED', roles: [role('USER')] };

const renderPage = async () => {
  render(
    <MemoryRouter>
      <ToastProvider>
        <UsersPage />
      </ToastProvider>
    </MemoryRouter>,
  );
  await screen.findByText('staff@gmail.com');
};
const rowOf = (email) => screen.getByText(email).closest('tr');

describe('Trang quản lý người dùng', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    usersApi.list.mockResolvedValue([ADMIN, STAFF, KHACH]);
    usersApi.roles.mockResolvedValue([role('ADMIN'), role('STAFF'), role('USER')]);
    usersApi.setStatus.mockResolvedValue({});
    usersApi.remove.mockResolvedValue(undefined);
    usersApi.create.mockResolvedValue({ ...KHACH, id: 'u-new', email: 'moi@gmail.com' });
    usersApi.update.mockResolvedValue(STAFF);
  });

  it('Hiện số liệu, tìm kiếm và lọc ngay trên trình duyệt', async () => {
    await renderPage();
    expect(screen.getByRole('button', { name: /Đã khóa/ })).toHaveTextContent('1');
    expect(within(rowOf('admin@gmail.com')).getByText('Bạn')).toBeInTheDocument();

    fireEvent.change(screen.getByRole('searchbox', { name: 'Tìm người dùng' }), { target: { value: '0901' } });
    expect(screen.queryByText('admin@gmail.com')).not.toBeInTheDocument();
    expect(screen.getByText('staff@gmail.com')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Xóa bộ lọc' }));
    fireEvent.change(screen.getByRole('combobox', { name: 'Lọc theo trạng thái' }), { target: { value: 'DISABLED' } });
    expect(screen.getByText('khach@gmail.com')).toBeInTheDocument();
    expect(screen.queryByText('staff@gmail.com')).not.toBeInTheDocument();
    expect(usersApi.list).toHaveBeenCalledTimes(1);
  });

  it('Không tự khóa / tự xóa chính mình', async () => {
    await renderPage();
    expect(within(rowOf('admin@gmail.com')).getByRole('button', { name: 'Khóa admin@gmail.com' })).toBeDisabled();
    expect(within(rowOf('admin@gmail.com')).getByRole('button', { name: 'Xóa admin@gmail.com' })).toBeDisabled();
  });

  it('Khóa phải xác nhận; mở khóa làm ngay', async () => {
    await renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Khóa staff@gmail.com' }));
    expect(usersApi.setStatus).not.toHaveBeenCalled();
    const dialog = screen.getByRole('dialog', { name: 'Khóa tài khoản' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Khóa tài khoản' }));
    await waitFor(() => expect(usersApi.setStatus).toHaveBeenCalledWith('u-staff', 'DISABLED'));

    await screen.findByText('khach@gmail.com');
    fireEvent.click(screen.getByRole('button', { name: 'Mở khóa khach@gmail.com' }));
    await waitFor(() => expect(usersApi.setStatus).toHaveBeenCalledWith('u-khach', 'ACTIVE'));
  });

  it('Thêm tài khoản gửi email, mật khẩu và vai trò đã chọn', async () => {
    await renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Thêm tài khoản' }));
    const dialog = screen.getByRole('dialog', { name: 'Thêm tài khoản' });
    fireEvent.change(within(dialog).getByLabelText(/Email/), { target: { value: 'moi@gmail.com' } });
    fireEvent.change(within(dialog).getByLabelText(/Mật khẩu/), { target: { value: 'matkhau123' } });
    fireEvent.change(within(dialog).getByLabelText('Vai trò'), { target: { value: 'STAFF' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Tạo tài khoản' }));
    await waitFor(() =>
      expect(usersApi.create).toHaveBeenCalledWith({ email: 'moi@gmail.com', password: 'matkhau123', fullName: null, roles: ['STAFF'] }),
    );
  });

  it('Sửa chính mình: không gửi vai trò; bỏ trống mật khẩu thì không gửi mật khẩu', async () => {
    await renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Sửa admin@gmail.com' }));
    const dialog = screen.getByRole('dialog', { name: 'Sửa tài khoản' });
    expect(within(dialog).getByLabelText(/Vai trò/)).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText('Số điện thoại'), { target: { value: '0987654321' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Lưu thay đổi' }));
    await waitFor(() =>
      expect(usersApi.update).toHaveBeenCalledWith('u-admin', { fullName: 'Quản Trị', phone: '0987654321', address: null }),
    );
  });
});

describe('Đổi vai trò người khác', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    usersApi.list.mockResolvedValue([ADMIN, STAFF, KHACH]);
    usersApi.roles.mockResolvedValue([role('ADMIN'), role('STAFF'), role('USER')]);
    usersApi.update.mockResolvedValue(STAFF);
  });

  it('Chỉ gửi roles khi vai trò thay đổi', async () => {
    await renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Sửa staff@gmail.com' }));
    const dialog = screen.getByRole('dialog', { name: 'Sửa tài khoản' });
    fireEvent.change(within(dialog).getByLabelText('Vai trò'), { target: { value: 'USER' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Lưu thay đổi' }));
    await waitFor(() =>
      expect(usersApi.update).toHaveBeenCalledWith('u-staff', { fullName: 'Nhân Viên', phone: '0901234567', address: null, roles: ['USER'] }),
    );
  });
});
