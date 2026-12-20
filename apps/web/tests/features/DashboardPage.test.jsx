import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../../src/components/Toast.jsx';
import { dashboardApi } from '../../src/features/dashboard/dashboardApi.js';
import DashboardPage from '../../src/features/dashboard/DashboardPage.jsx';

vi.mock('../../src/features/dashboard/dashboardApi.js', () => ({ dashboardApi: { get: vi.fn() } }));

const makeData = (range, { stockAlert = true, newReviews = 2 } = {}) => ({
  range,
  revenue: {
    total: 2500000,
    paidOrders: 4,
    ordersInRange: 6,
    series: [
      { period: '2026-12-20', label: '20/12', revenue: 0, orders: 0 },
      { period: '2026-12-21', label: '21/12', revenue: 2500000, orders: 4 },
    ],
  },
  topBooks: [{ bookId: 'b1', title: 'Đắc Nhân Tâm', image: null, sold: 7, revenue: 532000, stock: 13, deleted: false }],
  lowStock: { enabled: stockAlert, threshold: 10, items: stockAlert ? [{ bookId: 'b2', title: 'Mắt Biếc', image: null, stock: 0 }] : [] },
  todos: { pendingOrders: 3, awaitingTransfer: 1, ordersToShip: 2, newReviews, unansweredReviews: 5 },
});

const renderPage = () =>
  render(
    <MemoryRouter>
      <ToastProvider>
        <DashboardPage />
      </ToastProvider>
    </MemoryRouter>,
  );

describe('Trang Tổng quan', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    dashboardApi.get.mockImplementation(async (range) => makeData(range));
  });

  it('Hiện doanh thu, sách bán chạy, sắp hết hàng, việc cần làm (mặc định 30 ngày)', async () => {
    renderPage();
    expect(await screen.findByText('Đắc Nhân Tâm')).toBeInTheDocument();
    expect(dashboardApi.get).toHaveBeenCalledWith('30d');
    expect(screen.getByText('2,5 tr ₫')).toBeInTheDocument();
    expect(screen.getByText('Mắt Biếc')).toBeInTheDocument();
    expect(screen.getByText('Hết')).toBeInTheDocument();
    const todo = screen.getByRole('link', { name: /Đơn mới chờ xác nhận/ });
    expect(within(todo).getByText('3')).toBeInTheDocument();
    expect(todo).toHaveAttribute('href', '/admin/orders');
    expect(screen.getByRole('img', { name: 'Biểu đồ doanh thu' })).toBeInTheDocument();
  });

  it('Đổi khoảng thời gian -> gọi lại API; xem dạng bảng', async () => {
    renderPage();
    await screen.findByText('Đắc Nhân Tâm');
    fireEvent.click(screen.getByRole('button', { name: '12 tháng' }));
    await waitFor(() => expect(dashboardApi.get).toHaveBeenLastCalledWith('12m'));
    expect(screen.getByRole('button', { name: '12 tháng' })).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(screen.getByRole('button', { name: 'Xem dạng bảng' }));
    const table = screen.getByRole('table');
    expect(within(table).getByText('2.500.000 ₫')).toBeInTheDocument();
  });

  it('Tắt cảnh báo hết hàng / đánh giá mới trong Cài đặt -> ẩn đúng phần tương ứng', async () => {
    dashboardApi.get.mockResolvedValue(makeData('30d', { stockAlert: false, newReviews: null }));
    renderPage();
    expect(await screen.findByText('Cảnh báo đang tắt. Bật lại trong Cài đặt.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Đánh giá mới trong 7 ngày/ })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Đánh giá chưa trả lời/ })).toBeInTheDocument();
  });
});
