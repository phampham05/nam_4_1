import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../../src/components/Toast.jsx';
import BlockchainPanel from '../../src/features/orders/BlockchainPanel.jsx';
import { ordersApi } from '../../src/features/orders/ordersApi.js';

vi.mock('../../src/features/orders/ordersApi.js', () => ({
  ordersApi: { blockchain: vi.fn(), issueInvoice: vi.fn(), revokeInvoice: vi.fn() },
}));

const order = { orderId: 'o-1', orderCode: 'DH-B9688D6A', status: 'COMPLETED' };
const chain = { configured: true, contractAddress: '0x5FbDB2315678afecb367f032d93F642f64180aa3', chainId: 31337 };
const invoice = (patch) => ({
  status: 'ISSUED',
  orderCode: 'DH-B9688D6A',
  pdfSha256: 'a'.repeat(64),
  txHash: `0x${'1'.repeat(64)}`,
  blockNumber: 2,
  issuedAt: '2026-12-22T05:00:00Z',
  attempts: 1,
  lastError: null,
  verifyUrl: 'http://localhost:5173/verify/DH-B9688D6A',
  ...patch,
});
const view = (inv, flags = {}) => ({ invoice: inv, chain, canIssue: false, canRetry: false, canRevoke: false, ...flags });

const renderPanel = () =>
  render(
    <ToastProvider>
      <BlockchainPanel order={order} />
    </ToastProvider>,
  );

describe('Khối Blockchain trong chi tiết đơn (admin)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('Đã ghi lên chain: hiện trạng thái, link trang xác thực; thu hồi phải nhập lý do', async () => {
    ordersApi.blockchain.mockResolvedValue(view(invoice(), { canRevoke: true }));
    ordersApi.revokeInvoice.mockResolvedValue(view(invoice({ status: 'REVOKED', revokeReason: 'Khách trả hàng', revokedAt: '2026-12-23T01:00:00Z' })));
    renderPanel();

    expect(await screen.findByText('Đã ghi lên blockchain')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Trang xác thực/ })).toHaveAttribute('href', 'http://localhost:5173/verify/DH-B9688D6A');

    fireEvent.click(screen.getByRole('button', { name: 'Thu hồi hóa đơn' }));
    const dialog = screen.getByRole('dialog', { name: 'Thu hồi hóa đơn' });
    const confirm = within(dialog).getByRole('button', { name: 'Thu hồi hóa đơn' });
    expect(confirm).toBeDisabled(); // chưa có lý do
    fireEvent.change(within(dialog).getByLabelText('Lý do thu hồi'), { target: { value: '  Khách trả hàng ' } });
    fireEvent.click(confirm);

    await waitFor(() => expect(ordersApi.revokeInvoice).toHaveBeenCalledWith('o-1', 'Khách trả hàng'));
    expect(await screen.findByText('Đã thu hồi', { selector: 'span' })).toBeInTheDocument();
  });

  it('Lý do quá 200 byte (tiếng Việt có dấu) -> không cho thu hồi', async () => {
    ordersApi.blockchain.mockResolvedValue(view(invoice(), { canRevoke: true }));
    renderPanel();
    fireEvent.click(await screen.findByRole('button', { name: 'Thu hồi hóa đơn' }));
    const dialog = screen.getByRole('dialog', { name: 'Thu hồi hóa đơn' });
    fireEvent.change(within(dialog).getByLabelText('Lý do thu hồi'), { target: { value: 'ữ'.repeat(70) } });
    expect(within(dialog).getByText('210/200 byte')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Thu hồi hóa đơn' })).toBeDisabled();
  });

  it('Chờ ghi (chain tắt): hiện lỗi + nút Thử lại', async () => {
    ordersApi.blockchain.mockResolvedValue(view(invoice({ status: 'PENDING', txHash: null, lastError: '1502: Blockchain is not available' }), { canRetry: true }));
    ordersApi.issueInvoice.mockResolvedValue(view(invoice(), { canRevoke: true }));
    renderPanel();

    expect(await screen.findByText(/1502: Blockchain is not available/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    await waitFor(() => expect(ordersApi.issueInvoice).toHaveBeenCalledWith('o-1'));
    expect(await screen.findByText('Đã ghi lên blockchain')).toBeInTheDocument();
  });

  it('Đơn hoàn thành từ trước: nút "Phát hành lên chain"', async () => {
    ordersApi.blockchain.mockResolvedValue(view(null, { canIssue: true }));
    ordersApi.issueInvoice.mockResolvedValue(view(invoice(), { canRevoke: true }));
    renderPanel();
    fireEvent.click(await screen.findByRole('button', { name: 'Phát hành lên chain' }));
    await waitFor(() => expect(ordersApi.issueInvoice).toHaveBeenCalledWith('o-1'));
  });
});
