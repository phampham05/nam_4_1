import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../../src/components/Toast.jsx';
import TwoFactorCard from '../../src/features/mfa/TwoFactorCard.jsx';
import { mfaApi } from '../../src/features/mfa/mfaApi.js';

vi.mock('../../src/features/mfa/mfaApi.js', () => ({
  mfaApi: { status: vi.fn(), setup: vi.fn(), enable: vi.fn(), disable: vi.fn(), regenerateCodes: vi.fn() },
}));

const renderCard = () =>
  render(
    <ToastProvider>
      <TwoFactorCard />
    </ToastProvider>,
  );

const codes = Array.from({ length: 10 }, (_, i) => `CCCCC-DDDD${i}`);

describe('Giai đoạn 6B - thẻ Xác thực 2 lớp', () => {
  beforeEach(() => vi.clearAllMocks());

  it('Chưa bật: bật -> quét QR -> nhập mã -> hiện 10 mã dự phòng -> trạng thái Đang bật', async () => {
    mfaApi.status
      .mockResolvedValueOnce({ enabled: false, required: false, enabledAt: null, recoveryCodesLeft: 0 })
      .mockResolvedValueOnce({ enabled: true, required: false, enabledAt: '2027-01-02T03:04:05Z', recoveryCodesLeft: 10 });
    mfaApi.setup.mockResolvedValue({ secret: 'ABCDEFGHABCDEFGH', qrDataUrl: 'data:image/png;base64,QR', otpauthUrl: 'otpauth://x' });
    mfaApi.enable.mockResolvedValue({ recoveryCodes: codes });
    renderCard();

    fireEvent.click(await screen.findByRole('button', { name: 'Bật xác thực 2 lớp' }));
    expect(await screen.findByRole('img', { name: 'Mã QR cài xác thực 2 lớp' })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Mã 6 số trong ứng dụng xác thực'), { target: { value: '246810' } });
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận và bật' }));

    expect(await screen.findByRole('list', { name: 'Mã dự phòng' })).toBeInTheDocument();
    expect(mfaApi.enable).toHaveBeenCalledWith('246810');
    fireEvent.click(screen.getByRole('button', { name: 'Tôi đã lưu các mã này' }));
    expect(await screen.findByText('Đang bật')).toBeInTheDocument();
    expect(screen.getByText('10/10')).toBeInTheDocument();
  });

  it('ADMIN: không có nút tắt, chỉ tạo lại mã dự phòng', async () => {
    mfaApi.status.mockResolvedValue({ enabled: true, required: true, enabledAt: '2027-01-02T03:04:05Z', recoveryCodesLeft: 2 });
    renderCard();
    expect(await screen.findByText('ADMIN bắt buộc dùng 2 lớp, không thể tắt.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tắt xác thực 2 lớp' })).not.toBeInTheDocument();
    expect(screen.getByText('2/10')).toHaveClass('text-red-600');
  });

  it('STAFF / khách tắt 2FA: cần mật khẩu + mã; sai mật khẩu hiện lỗi', async () => {
    mfaApi.status.mockResolvedValue({ enabled: true, required: false, enabledAt: '2027-01-02T03:04:05Z', recoveryCodesLeft: 10 });
    mfaApi.disable.mockRejectedValueOnce(Object.assign(new Error('x'), { code: 1023 })).mockResolvedValueOnce(undefined);
    renderCard();

    fireEvent.click(await screen.findByRole('button', { name: 'Tắt xác thực 2 lớp' }));
    fireEvent.change(screen.getByLabelText('Mật khẩu hiện tại'), { target: { value: 'Secret123' } });
    fireEvent.change(screen.getByLabelText('Mã 6 số trong ứng dụng xác thực'), { target: { value: '135790' } });
    const submit = screen.getAllByRole('button', { name: 'Tắt xác thực 2 lớp' }).at(-1);
    fireEvent.click(submit);
    expect(await screen.findByRole('alert')).toHaveTextContent('Mật khẩu hiện tại không đúng');
    expect(mfaApi.disable).toHaveBeenCalledWith({ password: 'Secret123', code: '135790' });

    fireEvent.click(screen.getAllByRole('button', { name: 'Tắt xác thực 2 lớp' }).at(-1));
    await waitFor(() => expect(mfaApi.disable).toHaveBeenCalledTimes(2));
  });
});
