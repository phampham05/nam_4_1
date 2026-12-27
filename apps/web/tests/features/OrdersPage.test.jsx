import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../../src/components/Toast.jsx';
import OrdersPage from '../../src/features/orders/OrdersPage.jsx';
import { ordersApi } from '../../src/features/orders/ordersApi.js';
import { saveBlob } from '../../src/lib/api.js';

// Không thật sự tải file trong môi trường test
vi.mock('../../src/lib/api.js', async (importOriginal) => ({ ...(await importOriginal()), saveBlob: vi.fn() }));
vi.mock('../../src/features/orders/ordersApi.js', () => ({
  ordersApi: {
    list: vi.fn(),
    stats: vi.fn(),
    get: vi.fn(),
    updateStatus: vi.fn(),
    confirmPayment: vi.fn(),
    invoice: vi.fn(),
    blockchain: vi.fn(),
    issueInvoice: vi.fn(),
    revokeInvoice: vi.fn(),
  },
}));

const baseOrder = {
  customerEmail: 'khach@example.com',
  phone: '0912345678',
  address: '123 Nguyễn Trãi',
  createdAt: '2026-12-04T03:00:00Z',
  paidAt: null,
  itemCount: 2,
  items: [{ id: 'i1', bookId: 'b1', title: 'Đắc Nhân Tâm', image: null, quantity: 2, price: 76000, lineTotal: 152000 }],
  totalPrice: 152000,
  paymentSession: null,
};

const COD_ORDER = {
  ...baseOrder,
  orderId: 'o-cod',
  orderCode: 'DH-AAAA1111',
  customerName: 'Nguyễn Văn A',
  status: 'PENDING',
  paymentMethod: 'COD',
  paymentStatus: 'UNPAID',
  paymentReference: null,
  canCancel: true,
  nextStatuses: ['CONFIRMED', 'CANCELLED'],
};

const BANK_ORDER = {
  ...baseOrder,
  orderId: 'o-bank',
  orderCode: 'DH-BBBB2222',
  customerName: 'Trần Thị B',
  status: 'PENDING_PAYMENT',
  paymentMethod: 'BANK_TRANSFER',
  paymentStatus: 'PENDING',
  paymentReference: 'DH-BBBB2222',
  canCancel: true,
  nextStatuses: ['CONFIRMED', 'CANCELLED'],
  paymentSession: {
    status: 'PENDING',
    amount: 152000,
    reference: 'DH-BBBB2222',
    bankName: 'Vietcombank',
    accountNumber: '0000000000',
    qrUrl: 'https://img.vietqr.io/image/x.png',
  },
};

const renderPage = async (url = '/admin/orders') => {
  render(
    <MemoryRouter initialEntries={[url]}>
      <ToastProvider>
        <OrdersPage />
      </ToastProvider>
    </MemoryRouter>,
  );
  await screen.findByText('DH-AAAA1111');
};

const openDetail = async (code) => {
  fireEvent.click(screen.getByRole('button', { name: `Xem đơn ${code}` }));
  return screen.findByRole('dialog', { name: `Đơn hàng ${code}` });
};

describe('Trang quản lý đơn hàng', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    ordersApi.list.mockResolvedValue({ content: [COD_ORDER, BANK_ORDER], page: 0, size: 10, totalElements: 2, totalPages: 1 });
    ordersApi.stats.mockResolvedValue({
      totalOrders: 32,
      waitingOrders: 5,
      awaitingTransfer: 1,
      shippingOrders: 2,
      completedOrders: 10,
      cancelledOrders: 3,
      revenue: 4500000,
    });
    ordersApi.get.mockImplementation(async (id) => (id === 'o-bank' ? BANK_ORDER : COD_ORDER));
  });

  it('Tải danh sách + số liệu; hiện đúng nhãn trạng thái', async () => {
    await renderPage();
    expect(ordersApi.list).toHaveBeenCalledWith({ q: '', status: '', paymentStatus: '', paymentMethod: '', page: 0, size: 10 });
    const row = screen.getByText('DH-BBBB2222').closest('tr');
    expect(within(row).getByText('Chờ thanh toán')).toBeInTheDocument();
    expect(within(row).getByText('Chờ chuyển khoản')).toBeInTheDocument();
    expect(await screen.findByText('4,5 tr ₫')).toBeInTheDocument();
  });

  it('Lọc theo trạng thái và tìm theo mã đơn -> gọi API với bộ lọc', async () => {
    await renderPage();
    fireEvent.change(screen.getByRole('combobox', { name: 'Lọc theo trạng thái đơn' }), { target: { value: 'SHIPPING' } });
    await waitFor(() => expect(ordersApi.list).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'SHIPPING', page: 0 })));

    fireEvent.change(screen.getByRole('searchbox', { name: 'Tìm kiếm đơn hàng' }), { target: { value: 'DH-BBBB' } });
    await waitFor(() => expect(ordersApi.list).toHaveBeenLastCalledWith(expect.objectContaining({ q: 'DH-BBBB' })));
  });

  it('Bấm thẻ "Chờ chuyển khoản" -> lọc nhanh đơn chuyển khoản đang chờ', async () => {
    await renderPage();
    fireEvent.click(screen.getByRole('button', { name: /^Chờ chuyển khoản/ }));
    await waitFor(() =>
      expect(ordersApi.list).toHaveBeenLastCalledWith(expect.objectContaining({ paymentMethod: 'BANK_TRANSFER', paymentStatus: 'PENDING' })),
    );
  });

  it('Đơn COD: bấm "Xác nhận đơn" -> gọi API đổi trạng thái', async () => {
    ordersApi.updateStatus.mockResolvedValue({ ...COD_ORDER, status: 'CONFIRMED', nextStatuses: ['SHIPPING', 'CANCELLED'] });
    await renderPage();
    const dialog = await openDetail('DH-AAAA1111');

    fireEvent.click(within(dialog).getByRole('button', { name: 'Xác nhận đơn' }));
    await waitFor(() => expect(ordersApi.updateStatus).toHaveBeenCalledWith('o-cod', 'CONFIRMED'));
    expect(await within(dialog).findByRole('button', { name: 'Bắt đầu giao hàng' })).toBeInTheDocument();
  });

  it('Hủy đơn phải xác nhận lại trước khi gọi API', async () => {
    ordersApi.updateStatus.mockResolvedValue({ ...COD_ORDER, status: 'CANCELLED', nextStatuses: [] });
    await renderPage();
    const dialog = await openDetail('DH-AAAA1111');

    fireEvent.click(within(dialog).getByRole('button', { name: 'Hủy đơn' }));
    expect(ordersApi.updateStatus).not.toHaveBeenCalled();
    const confirm = screen.getByRole('dialog', { name: 'Hủy đơn hàng' });
    fireEvent.click(within(confirm).getByRole('button', { name: 'Hủy đơn' }));
    await waitFor(() => expect(ordersApi.updateStatus).toHaveBeenCalledWith('o-cod', 'CANCELLED'));
  });

  it('Đơn chuyển khoản: chưa nhận tiền thì khóa "Xác nhận đơn"; xác nhận đã nhận tiền -> gọi API', async () => {
    ordersApi.confirmPayment.mockResolvedValue({ ...BANK_ORDER, status: 'CONFIRMED', paymentStatus: 'PAID', nextStatuses: ['SHIPPING', 'CANCELLED'] });
    await renderPage();
    const dialog = await openDetail('DH-BBBB2222');

    expect(within(dialog).getByRole('button', { name: 'Xác nhận đơn' })).toBeDisabled();
    expect(within(dialog).getByRole('img', { name: 'Mã QR chuyển khoản DH-BBBB2222' })).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Xác nhận đã nhận tiền' }));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Xác nhận đã nhận tiền' })).getByRole('button', { name: 'Đã nhận tiền' }));
    await waitFor(() => expect(ordersApi.confirmPayment).toHaveBeenCalledWith('o-bank'));
    expect(await screen.findByText('Đã xác nhận thanh toán đơn DH-BBBB2222')).toBeInTheDocument();
  });

  it('Tải PDF hóa đơn', async () => {
    const blob = new Blob(['%PDF-']);
    ordersApi.invoice.mockResolvedValue({ blob, fileName: 'hoa-don-DH-AAAA1111.pdf' });
    await renderPage();
    const dialog = await openDetail('DH-AAAA1111');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Tải PDF' }));
    await waitFor(() => expect(saveBlob).toHaveBeenCalledWith(blob, 'hoa-don-DH-AAAA1111.pdf'));
    expect(ordersApi.invoice).toHaveBeenCalledWith('o-cod');
  });
});
