import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../../src/components/Toast.jsx';
import BooksPage from '../../src/features/books/BooksPage.jsx';
import { booksApi } from '../../src/features/books/booksApi.js';

// Giả lập API: test chỉ kiểm tra giao diện gọi đúng API, không cần backend chạy
vi.mock('../../src/features/books/booksApi.js', () => ({
  booksApi: {
    list: vi.fn(),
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

const renderPage = async () => {
  render(
    <ToastProvider>
      <BooksPage />
    </ToastProvider>,
  );
  await screen.findByText('Sách A');
};

const press = (key, extra = {}) => fireEvent.keyDown(window, { key, ...extra });

describe('Trang quản lý sách', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    booksApi.list.mockResolvedValue({ content: BOOKS, page: 0, size: 10, totalElements: 2, totalPages: 1 });
    booksApi.categories.mockResolvedValue(['Kỹ năng', 'Văn học']);
    booksApi.remove.mockResolvedValue(undefined);
    booksApi.bulkDelete.mockResolvedValue({ deleted: 2 });
    booksApi.copy.mockResolvedValue({ ...BOOKS[0], id: 'b3', title: 'Sách A (Bản sao)' });
  });

  it('Tải danh sách theo trang từ API (phân trang phía server)', async () => {
    await renderPage();
    expect(booksApi.list).toHaveBeenCalledWith({ q: '', category: '', sort: 'popular', page: 0, size: 10 });
    expect(screen.getByText('Sách B')).toBeInTheDocument();
    expect(screen.getByText('Hết hàng')).toBeInTheDocument();
  });

  it('Tìm kiếm: gõ từ khóa -> gọi API với q', async () => {
    await renderPage();
    fireEvent.change(screen.getByRole('searchbox', { name: 'Tìm kiếm sách' }), { target: { value: 'nhân tâm' } });
    await waitFor(() => expect(booksApi.list).toHaveBeenLastCalledWith(expect.objectContaining({ q: 'nhân tâm', page: 0 })));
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
