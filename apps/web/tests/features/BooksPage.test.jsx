import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../../src/components/Toast.jsx';
import BooksPage from '../../src/features/books/BooksPage.jsx';
import { booksApi } from '../../src/features/books/booksApi.js';

// Giả lập API: test chỉ kiểm tra giao diện gọi đúng API, không cần backend chạy
vi.mock('../../src/features/books/booksApi.js', () => ({
  booksApi: {
    list: vi.fn(),
    stats: vi.fn(),
    categories: vi.fn(),
    remove: vi.fn(),
    bulkDelete: vi.fn(),
    copy: vi.fn(),
    bulkCopy: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    uploadImage: vi.fn(),
    exportFile: vi.fn(),
    importPreview: vi.fn(),
    importCommit: vi.fn(),
  },
}));

const BOOKS = [
  { id: 'b1', title: 'Sách A', author: 'Tác giả A', category: 'Văn học', price: 50000, stock: 5, rating: 4, image: null, description: null },
  { id: 'b2', title: 'Sách B', author: 'Tác giả B', category: 'Kỹ năng', price: 70000, stock: 0, rating: 5, image: null, description: null },
];

const renderPage = async (initialUrl = '/admin/books') => {
  render(
    <MemoryRouter initialEntries={[initialUrl]}>
      <ToastProvider>
        <BooksPage />
      </ToastProvider>
    </MemoryRouter>,
  );
  await screen.findByText('Sách A');
};

const press = (key, extra = {}) => fireEvent.keyDown(window, { key, ...extra });
const rowOf = (title) => screen.getByText(title).closest('tr');

describe('Trang quản lý sách', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    booksApi.list.mockResolvedValue({ content: BOOKS, page: 0, size: 10, totalElements: 2, totalPages: 1 });
    booksApi.stats.mockResolvedValue({ totalBooks: 19, lowStock: 3, outOfStock: 1, totalStock: 250, inventoryValue: 12500000, deletedBooks: 2 });
    booksApi.categories.mockResolvedValue(['Kỹ năng', 'Văn học']);
    booksApi.remove.mockResolvedValue(undefined);
    booksApi.bulkDelete.mockResolvedValue({ deleted: 2 });
    booksApi.copy.mockResolvedValue({ ...BOOKS[0], id: 'b3', title: 'Sách A (Bản sao)' });
  });

  it('Tải danh sách theo trang từ API (phân trang phía server) và hiện thống kê', async () => {
    await renderPage();
    expect(booksApi.list).toHaveBeenCalledWith({ q: '', category: '', sort: 'popular', page: 0, size: 10 });
    expect(within(rowOf('Sách B')).getByText('Hết hàng')).toBeInTheDocument();
    expect(await screen.findByText('12,5 tr ₫')).toBeInTheDocument();
    expect(screen.getByText('2 sách trong thùng rác')).toBeInTheDocument();
  });

  it('Tìm kiếm: gõ từ khóa -> gọi API với q', async () => {
    await renderPage();
    fireEvent.change(screen.getByRole('searchbox', { name: 'Tìm kiếm sách' }), { target: { value: 'nhân tâm' } });
    await waitFor(() => expect(booksApi.list).toHaveBeenLastCalledWith(expect.objectContaining({ q: 'nhân tâm', page: 0 })));
  });

  it('Mở trang với ?q= trên URL (tìm nhanh từ thanh trên cùng) -> tìm ngay theo từ khóa', async () => {
    await renderPage('/admin/books?q=dế mèn');
    expect(screen.getByRole('searchbox', { name: 'Tìm kiếm sách' })).toHaveValue('dế mèn');
    expect(booksApi.list).toHaveBeenCalledWith(expect.objectContaining({ q: 'dế mèn' }));
  });

  it('Nút "Làm mới" tải lại dữ liệu và báo cho người dùng', async () => {
    await renderPage();
    const refresh = screen.getByRole('button', { name: 'Làm mới' });
    await waitFor(() => expect(refresh).toBeEnabled()); // nút bị khóa trong lúc đang tải
    const callsBefore = booksApi.list.mock.calls.length;
    fireEvent.click(refresh);
    expect(await screen.findByText('Đã cập nhật danh sách (2 sách)')).toBeInTheDocument();
    expect(booksApi.list.mock.calls.length).toBe(callsBefore + 1);
    expect(booksApi.stats).toHaveBeenCalledTimes(2);
  });

  it('"Xóa bộ lọc" chỉ hiện khi đang lọc và đưa bộ lọc về mặc định', async () => {
    await renderPage();
    expect(screen.queryByRole('button', { name: 'Xóa bộ lọc' })).not.toBeInTheDocument();

    await screen.findByRole('option', { name: 'Văn học' }); // chờ tải xong danh sách danh mục
    fireEvent.change(screen.getByRole('combobox', { name: 'Lọc theo danh mục' }), { target: { value: 'Văn học' } });
    await waitFor(() => expect(booksApi.list).toHaveBeenLastCalledWith(expect.objectContaining({ category: 'Văn học' })));

    fireEvent.click(screen.getByRole('button', { name: 'Xóa bộ lọc' }));
    await waitFor(() => expect(booksApi.list).toHaveBeenLastCalledWith({ q: '', category: '', sort: 'popular', page: 0, size: 10 }));
    expect(screen.queryByRole('button', { name: 'Xóa bộ lọc' })).not.toBeInTheDocument();
  });

  it('Ẩn/hiện cột: bỏ tích "Danh mục" -> cột biến mất và được ghi nhớ', async () => {
    await renderPage();
    expect(screen.getByRole('columnheader', { name: 'Danh mục' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Cột' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Danh mục' }));

    expect(screen.queryByRole('columnheader', { name: 'Danh mục' })).not.toBeInTheDocument();
    expect(JSON.parse(window.localStorage.getItem('np.admin.books.columns')).category).toBe(false);
  });

  it('Phím N mở hộp thoại thêm sách, Esc đóng lại', async () => {
    await renderPage();
    press('n');
    expect(screen.getByRole('dialog', { name: 'Thêm sách mới' })).toBeInTheDocument();
    press('Escape');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('Chọn 2 sách -> Xóa -> xác nhận -> gọi API xóa nhiều', async () => {
    await renderPage();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Chọn Sách A' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Chọn Sách B' }));
    expect(screen.getByText('Đã chọn 2 sách')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Xóa' }));
    const dialog = screen.getByRole('dialog', { name: 'Xóa sách' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Xóa 2 sách' }));

    await waitFor(() => expect(booksApi.bulkDelete).toHaveBeenCalledWith(['b1', 'b2']));
  });

  it('Bấm chọn 1 dòng rồi nhấn Delete -> xóa đúng sách đó', async () => {
    await renderPage();
    fireEvent.click(screen.getByText('Sách B'));
    press('Delete');
    fireEvent.click(screen.getByRole('button', { name: 'Xóa 1 sách' }));
    await waitFor(() => expect(booksApi.remove).toHaveBeenCalledWith('b2'));
  });

  it('Ctrl+D sao chép sách đang chọn', async () => {
    await renderPage();
    fireEvent.click(screen.getByText('Sách A'));
    press('d', { ctrlKey: true });
    await waitFor(() => expect(booksApi.copy).toHaveBeenCalledWith('b1'));
  });

  it('Nhấn E khi chưa chọn sách -> chỉ nhắc nhở, không mở form', async () => {
    await renderPage();
    press('e');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(await screen.findByText(/Hãy chọn 1 sách để sửa/)).toBeInTheDocument();
  });
});
