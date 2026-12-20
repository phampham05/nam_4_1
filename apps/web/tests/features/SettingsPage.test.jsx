import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../../src/components/Toast.jsx';
import SettingsPage from '../../src/features/settings/SettingsPage.jsx';
import { api } from '../../src/lib/api.js';

vi.mock('../../src/lib/api.js', async (importOriginal) => ({
  ...(await importOriginal()),
  api: { get: vi.fn(), put: vi.fn() },
}));

const SETTINGS = { storeName: 'BookStore', officeAddress: 'Hà Nội', supportPhone: '0368619745', newReview: false, periodicEmail: true, stockAlert: false };

describe('Trang Cài đặt', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.get.mockResolvedValue(SETTINGS);
    api.put.mockImplementation(async (_path, body) => body);
  });

  it('Chưa sửa gì thì không bấm Lưu được; sửa xong gửi đủ dữ liệu lên API', async () => {
    render(
      <ToastProvider>
        <SettingsPage />
      </ToastProvider>,
    );
    const name = await screen.findByRole('textbox', { name: /Tên cửa hàng/ });
    const save = screen.getByRole('button', { name: 'Lưu cài đặt' });
    expect(save).toBeDisabled();

    fireEvent.change(name, { target: { value: 'PP Bookstore' } });
    fireEvent.click(screen.getByRole('switch', { name: /Cảnh báo sắp hết hàng/ }));
    expect(screen.getByRole('switch', { name: /Gửi email báo cáo định kỳ/ })).toBeDisabled();
    fireEvent.click(save);

    await waitFor(() => expect(api.put).toHaveBeenCalledWith('/settings', { ...SETTINGS, storeName: 'PP Bookstore', stockAlert: true }));
    expect(await screen.findByText('Đã lưu cài đặt')).toBeInTheDocument();
  });
});
