import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import BankTransactionsPage from '../../src/features/payments/BankTransactionsPage.jsx';
import { paymentsApi } from '../../src/features/payments/paymentsApi.js';

vi.mock('../../src/features/payments/paymentsApi.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, paymentsApi: { bankTransactions: vi.fn() } };
});

const page = (content, extra = {}) => ({ content, page: 0, size: 20, totalElements: content.length, totalPages: 1, webhookConfigured: true, ...extra });
const TXNS = [
  {
    id: 1, providerTransactionId: '92704', gateway: 'MBBank', accountNumber: '0123499999', transferType: 'in', amount: 231000,
    content: 'DHB9688D6A chuyen tien', transactionTime: '2026-12-29 14:02:37', orderId: 'o1', orderCode: 'DH-B9688D6A',
    orderStatus: 'CONFIRMED', orderTotal: 231000, result: 'MATCHED', receivedAt: '2026-12-29T07:02:38Z',
  },
  {
    id: 2, providerTransactionId: '92705', gateway: 'MBBank', accountNumber: '0123499999', transferType: 'in', amount: 100000,
    content: 'DH1234ABCD', transactionTime: '2026-12-29 14:05:00', orderId: 'o2', orderCode: 'DH-1234ABCD',
    orderStatus: 'PENDING_PAYMENT', orderTotal: 128000, result: 'AMOUNT_MISMATCH', receivedAt: '2026-12-29T07:05:01Z',
  },
];

const renderPage = () =>
  render(
    <MemoryRouter>
      <BankTransactionsPage />
    </MemoryRouter>,
  );

describe('Giai đoạn 7B - trang Giao dịch ngân hàng', () => {
  beforeEach(() => paymentsApi.bankTransactions.mockReset());

  it('Hiện giao dịch: tự xác nhận / sai số tiền (kèm tổng tiền đơn) và link sang đơn hàng', async () => {
    paymentsApi.bankTransactions.mockResolvedValue(page(TXNS));
    renderPage();
    expect(await screen.findByText('DHB9688D6A chuyen tien')).toBeInTheDocument();
    expect(screen.getAllByText('Đã tự xác nhận')).toHaveLength(2);
    expect(screen.getAllByText('Sai số tiền')).toHaveLength(2);
    expect(screen.getByText(/Đơn: 128\.000/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'DH-1234ABCD' })).toHaveAttribute('href', '/admin/orders?q=DH-1234ABCD');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('Lọc theo kết quả gửi đúng tham số; webhook chưa cấu hình -> cảnh báo', async () => {
    paymentsApi.bankTransactions.mockResolvedValue(page([], { webhookConfigured: false }));
    renderPage();
    expect(await screen.findByRole('alert')).toHaveTextContent('SEPAY_WEBHOOK_SECRET');
    fireEvent.change(screen.getByLabelText('Lọc theo kết quả đối chiếu'), { target: { value: 'AMOUNT_MISMATCH' } });
    await waitFor(() => expect(paymentsApi.bankTransactions).toHaveBeenLastCalledWith(expect.objectContaining({ result: 'AMOUNT_MISMATCH', page: 0 })));
  });
});
