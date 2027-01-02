import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import LoginPage from '../../src/pages/LoginPage.jsx';

const auth = {
  status: 'anonymous',
  login: vi.fn(),
  verifyMfa: vi.fn(),
  startRequiredMfaSetup: vi.fn(),
  activateRequiredMfa: vi.fn(),
  acceptToken: vi.fn(),
};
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
    Object.values(auth).forEach((fn) => typeof fn === 'function' && fn.mockReset());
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

  it('Giai đoạn 6B: đã bật 2FA -> hiện bước nhập mã 6 số, đúng mã mới vào trang', async () => {
    auth.login.mockResolvedValue({ mfa: { mfaRequired: true, mfaToken: 'ticket-1' } });
    auth.verifyMfa.mockRejectedValueOnce(apiError(1801)).mockResolvedValueOnce({ authenticated: true });
    renderLogin('shop', '/login');
    submit();

    const codeInput = await screen.findByLabelText('Mã 6 số trong ứng dụng xác thực');
    expect(screen.getByRole('heading', { name: 'Xác thực 2 lớp' })).toBeInTheDocument();
    const confirm = screen.getByRole('button', { name: 'Xác nhận' });
    expect(confirm).toBeDisabled();

    fireEvent.change(codeInput, { target: { value: '12a34 56' } }); // chỉ giữ chữ số
    expect(codeInput).toHaveValue('123456');
    fireEvent.click(confirm);
    expect(await screen.findByRole('alert')).toHaveTextContent('Mã xác thực không đúng');
    expect(auth.verifyMfa).toHaveBeenCalledWith('ticket-1', { code: '123456' });

    fireEvent.change(screen.getByLabelText('Mã 6 số trong ứng dụng xác thực'), { target: { value: '654321' } });
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận' }));
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/'));
  });

  it('Giai đoạn 6B: dùng mã dự phòng thay cho mã 6 số', async () => {
    auth.login.mockResolvedValue({ mfa: { mfaRequired: true, mfaToken: 'ticket-2' } });
    auth.verifyMfa.mockResolvedValue({ authenticated: true, recoveryCodesLeft: 9 });
    renderLogin('admin', '/admin/login');
    submit();

    fireEvent.click(await screen.findByRole('button', { name: 'Mất điện thoại? Dùng mã dự phòng' }));
    fireEvent.change(screen.getByLabelText('Mã dự phòng'), { target: { value: 'ABCDE-FGH23' } });
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận' }));
    await waitFor(() => expect(auth.verifyMfa).toHaveBeenCalledWith('ticket-2', { recoveryCode: 'ABCDE-FGH23' }));
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/admin'));
  });

  it('Giai đoạn 6B: ADMIN lần đầu phải quét QR, nhập mã, lưu 10 mã dự phòng rồi mới vào', async () => {
    auth.login.mockResolvedValue({ mfa: { mfaSetupRequired: true, mfaToken: 'ticket-setup' } });
    auth.startRequiredMfaSetup.mockResolvedValue({ secret: 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', qrDataUrl: 'data:image/png;base64,AAA', otpauthUrl: 'otpauth://x' });
    const codes = Array.from({ length: 10 }, (_, i) => `AAAAA-BBBB${i}`);
    auth.activateRequiredMfa.mockResolvedValue({ token: 'access-1', recoveryCodes: codes });
    auth.acceptToken.mockResolvedValue({ email: 'admin@pp.vn' });
    renderLogin('admin', '/admin/login');
    submit();

    expect(await screen.findByRole('img', { name: 'Mã QR cài xác thực 2 lớp' })).toHaveAttribute('src', 'data:image/png;base64,AAA');
    expect(screen.getByTestId('mfa-secret')).toHaveTextContent('GEZD GNBV GY3T');
    expect(auth.startRequiredMfaSetup).toHaveBeenCalledWith('ticket-setup');

    fireEvent.change(screen.getByLabelText('Mã 6 số trong ứng dụng xác thực'), { target: { value: '111222' } });
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận và bật' }));

    const list = await screen.findByRole('list', { name: 'Mã dự phòng' });
    expect(list.querySelectorAll('li')).toHaveLength(10);
    expect(auth.acceptToken).not.toHaveBeenCalled(); // chưa vào trang khi chưa xác nhận đã lưu mã

    fireEvent.click(screen.getByRole('button', { name: 'Đã lưu, vào trang quản trị' }));
    await waitFor(() => expect(auth.acceptToken).toHaveBeenCalledWith('access-1'));
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/admin'));
  });

  it('Giai đoạn 6B: vé 2FA hết hạn (1802) -> quay về bước mật khẩu và báo lỗi', async () => {
    auth.login.mockResolvedValue({ mfa: { mfaRequired: true, mfaToken: 'old' } });
    auth.verifyMfa.mockRejectedValue(apiError(1802));
    renderLogin('shop', '/login');
    submit();
    fireEvent.change(await screen.findByLabelText('Mã 6 số trong ứng dụng xác thực'), { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('hết hạn');
    expect(screen.getByRole('heading', { name: 'Chào mừng trở lại' })).toBeInTheDocument();
  });
});
