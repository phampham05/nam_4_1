import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../../src/components/Toast.jsx';
import ReviewsPage from '../../src/features/reviews/ReviewsPage.jsx';
import { reviewsApi } from '../../src/features/reviews/reviewsApi.js';

vi.mock('../../src/features/reviews/reviewsApi.js', () => ({
  reviewsApi: { list: vi.fn(), summary: vi.fn(), get: vi.fn(), setStatus: vi.fn(), reply: vi.fn(), suggestReply: vi.fn() },
}));

const base = {
  bookId: 'b1',
  bookTitle: 'Đắc Nhân Tâm',
  bookImage: null,
  userName: null,
  verifiedPurchase: true,
  createdAt: '2026-12-20T03:00:00Z',
  updatedAt: '2026-12-20T03:00:00Z',
  repliedAt: null,
  customerReply: null,
  legacyReplies: [],
};
const VISIBLE = { ...base, id: 'r1', userEmail: 'an@gmail.com', rating: 5, content: 'Sách rất hay', status: 'APPROVED', adminReply: null };
const HIDDEN = { ...base, id: 'r2', userEmail: 'binh@gmail.com', rating: 1, content: 'Nội dung vi phạm', status: 'REJECTED', adminReply: 'Cảm ơn bạn' };

const renderPage = async () => {
  render(
    <MemoryRouter>
      <ToastProvider>
        <ReviewsPage />
      </ToastProvider>
    </MemoryRouter>,
  );
  await screen.findByText('Sách rất hay');
};
const cardOf = (email) => screen.getByRole('article', { name: `Đánh giá của ${email}` });

describe('Trang quản lý đánh giá', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    reviewsApi.list.mockResolvedValue({ content: [VISIBLE, HIDDEN], page: 0, size: 10, totalElements: 2, totalPages: 1 });
    reviewsApi.summary.mockResolvedValue({ totalReviews: 6, approvedReviews: 5, hiddenReviews: 1, pendingReviews: 0, newLast7Days: 2, unansweredReviews: 3, averageRating: 4.6 });
    reviewsApi.setStatus.mockResolvedValue({});
    reviewsApi.reply.mockResolvedValue({});
  });

  it('Tải danh sách + số liệu; lọc theo số sao gọi lại API', async () => {
    await renderPage();
    expect(reviewsApi.list).toHaveBeenCalledWith({ q: '', status: '', rating: '', page: 0, size: 10 });
    expect(await screen.findByText('4.6 ★')).toBeInTheDocument();
    expect(within(cardOf('binh@gmail.com')).getByText('Đã ẩn')).toBeInTheDocument();

    fireEvent.change(screen.getByRole('combobox', { name: 'Lọc theo số sao' }), { target: { value: '1' } });
    await waitFor(() => expect(reviewsApi.list).toHaveBeenLastCalledWith(expect.objectContaining({ rating: '1', page: 0 })));
  });

  it('Ẩn đánh giá phải xác nhận trước; hiện lại thì làm ngay', async () => {
    await renderPage();
    fireEvent.click(within(cardOf('an@gmail.com')).getByRole('button', { name: 'Ẩn' }));
    expect(reviewsApi.setStatus).not.toHaveBeenCalled();
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Ẩn đánh giá' })).getByRole('button', { name: 'Ẩn đánh giá' }));
    await waitFor(() => expect(reviewsApi.setStatus).toHaveBeenCalledWith('r1', 'REJECTED'));

    fireEvent.click(within(cardOf('binh@gmail.com')).getByRole('button', { name: 'Hiện lại' }));
    await waitFor(() => expect(reviewsApi.setStatus).toHaveBeenCalledWith('r2', 'APPROVED'));
  });

  it('Trả lời đánh giá; sửa và xóa câu trả lời đã có', async () => {
    await renderPage();
    const card = cardOf('an@gmail.com');
    fireEvent.click(within(card).getByRole('button', { name: 'Trả lời' }));
    fireEvent.change(within(card).getByRole('textbox', { name: 'Câu trả lời của cửa hàng' }), { target: { value: '  Cảm ơn bạn!  ' } });
    fireEvent.click(within(card).getByRole('button', { name: 'Lưu trả lời' }));
    await waitFor(() => expect(reviewsApi.reply).toHaveBeenCalledWith('r1', 'Cảm ơn bạn!'));

    fireEvent.click(within(cardOf('binh@gmail.com')).getByRole('button', { name: 'Xóa trả lời' }));
    await waitFor(() => expect(reviewsApi.reply).toHaveBeenCalledWith('r2', ''));
  });

  it('AI gợi ý: điền nháp vào ô trả lời, KHÔNG tự gửi', async () => {
    reviewsApi.suggestReply.mockResolvedValue({ text: 'Cảm ơn bạn đã tin tưởng cửa hàng.' });
    await renderPage();
    const card = cardOf('an@gmail.com');
    fireEvent.click(within(card).getByRole('button', { name: 'AI gợi ý trả lời' }));
    expect(await within(card).findByDisplayValue('Cảm ơn bạn đã tin tưởng cửa hàng.')).toBeInTheDocument();
    expect(reviewsApi.reply).not.toHaveBeenCalled();
  });
});
