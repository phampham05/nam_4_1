import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../../src/components/Toast.jsx';
import BookDetailPage from '../../src/features/shop/BookDetailPage.jsx';
import CheckoutPage from '../../src/features/shop/CheckoutPage.jsx';
import MyOrderDetailPage from '../../src/features/shop/MyOrderDetailPage.jsx';
import ShopHomePage from '../../src/features/shop/ShopHomePage.jsx';
import { shopApi } from '../../src/features/shop/shopApi.js';

const auth = { status: 'anonymous', user: null };
const cartState = { cart: { items: [], totalItems: 0, totalQuantity: 0, totalPrice: 0 }, refresh: vi.fn(), setCart: vi.fn() };

vi.mock('../../src/auth/AuthContext.jsx', () => ({ useAuth: () => ({ ...auth, hasPermission: () => false }) }));
vi.mock('../../src/features/shop/CartContext.jsx', () => ({ useCart: () => cartState }));
vi.mock('../../src/features/shop/shopApi.js', () => ({
  shopApi: Object.fromEntries(
    ['books', 'categories', 'book', 'reviews', 'myReviewStatus', 'addToCart', 'placeOrder', 'myOrder', 'paymentSession', 'cancelOrder', 'invoice', 'cart'].map((k) => [k, vi.fn()]),
  ),
}));

const BOOK = { id: 'b1', title: 'Dế Mèn Phiêu Lưu Ký', author: 'Tô Hoài', category: 'Thiếu nhi', price: 76000, rating: 4.5, stock: 3, image: null, description: 'Truyện thiếu nhi' };

function Where() {
  const location = useLocation();
  return <p data-testid="where">{location.pathname}</p>;
}

const renderAt = (path, routePath, element) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <ToastProvider>
        <Routes>
          <Route path={routePath} element={element} />
          <Route path="*" element={<Where />} />
        </Routes>
      </ToastProvider>
    </MemoryRouter>,
  );

describe('Giao diện khách hàng', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.assign(auth, { status: 'anonymous', user: null });
    cartState.cart = { items: [], totalItems: 0, totalQuantity: 0, totalPrice: 0 };
    shopApi.categories.mockResolvedValue(['Thiếu nhi', 'Văn học']);
    shopApi.books.mockResolvedValue({ content: [BOOK], totalElements: 1, totalPages: 1 });
    shopApi.book.mockResolvedValue(BOOK);
    shopApi.reviews.mockResolvedValue({ summary: { average: 0, count: 0 }, reviews: [] });
  });

  it('Trang chủ: hiện sách, lọc theo thể loại gọi lại API với category', async () => {
    renderAt('/', '/', <ShopHomePage />);
    expect(await screen.findByText('Dế Mèn Phiêu Lưu Ký')).toBeInTheDocument();
    expect(screen.getByText('76.000 ₫')).toBeInTheDocument();
    await screen.findByRole('option', { name: 'Văn học' });
    fireEvent.change(screen.getByRole('combobox', { name: 'Thể loại' }), { target: { value: 'Văn học' } });
    await waitFor(() => expect(shopApi.books).toHaveBeenLastCalledWith(expect.objectContaining({ category: 'Văn học', page: 0 })));
  });

  it('Chi tiết sách: chưa đăng nhập bấm "Thêm vào giỏ" -> chuyển tới trang đăng nhập', async () => {
    renderAt('/books/b1', '/books/:id', <BookDetailPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Thêm vào giỏ' }));
    expect(await screen.findByTestId('where')).toHaveTextContent('/login');
    expect(shopApi.addToCart).not.toHaveBeenCalled();
  });

  it('Chi tiết sách: đã đăng nhập -> thêm đúng số lượng, cập nhật giỏ', async () => {
    Object.assign(auth, { status: 'authenticated', user: { email: 'a@gmail.com' } });
    shopApi.myReviewStatus.mockResolvedValue({ canReview: false, reason: 'NOT_PURCHASED', review: null });
    shopApi.addToCart.mockResolvedValue({});
    renderAt('/books/b1', '/books/:id', <BookDetailPage />);
    fireEvent.change(await screen.findByLabelText('Số lượng'), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Thêm vào giỏ' }));
    await waitFor(() => expect(shopApi.addToCart).toHaveBeenCalledWith('b1', 2));
    expect(cartState.refresh).toHaveBeenCalled();
  });

  it('Đặt hàng: gửi SĐT, địa chỉ, cách thanh toán rồi mở trang chi tiết đơn', async () => {
    Object.assign(auth, { status: 'authenticated', user: { email: 'a@gmail.com', phone: '0912345678', address: 'Hà Nội' } });
    cartState.cart = { items: [{ id: 'c1', bookId: 'b1', title: BOOK.title, quantity: 2, unitPrice: 76000, lineTotal: 152000 }], totalItems: 1, totalQuantity: 2, totalPrice: 152000 };
    shopApi.placeOrder.mockResolvedValue({ orderId: 'o1' });
    renderAt('/checkout', '/checkout', <CheckoutPage />);
    fireEvent.click(screen.getByLabelText(/Chuyển khoản ngân hàng/));
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận đặt hàng' }));
    await waitFor(() => expect(shopApi.placeOrder).toHaveBeenCalledWith({ phone: '0912345678', address: 'Hà Nội', paymentMethod: 'BANK_TRANSFER' }));
    expect(await screen.findByTestId('where')).toHaveTextContent('/orders/o1');
  });

  it('Đơn chờ chuyển khoản: hiện mã QR + nội dung CK; đơn hoàn thành: có nút xác thực blockchain', async () => {
    Object.assign(auth, { status: 'authenticated', user: { email: 'a@gmail.com' } });
    const order = { orderId: 'o1', orderCode: 'DH-B9688D6A', createdAt: '2026-12-29T01:00:00Z', status: 'PENDING_PAYMENT', paymentStatus: 'PENDING', paymentMethod: 'BANK_TRANSFER', totalPrice: 152000, itemCount: 2, items: [], phone: '0912345678', address: 'Hà Nội', canCancel: true };
    shopApi.myOrder.mockResolvedValue(order);
    shopApi.paymentSession.mockResolvedValue({
      orderId: 'o1',
      paymentSession: { qrUrl: 'https://img.vietqr.io/x.png', bankName: 'MB', accountNumber: '0123', accountHolder: 'PP', amount: 152000, reference: 'DHB9688D6A' },
    });
    const { unmount } = renderAt('/orders/o1', '/orders/:id', <MyOrderDetailPage />);
    expect(await screen.findByAltText('Mã QR chuyển khoản')).toBeInTheDocument();
    expect(screen.getByText('DHB9688D6A')).toBeInTheDocument();
    unmount();

    shopApi.myOrder.mockResolvedValue({ ...order, status: 'COMPLETED', paymentStatus: 'PAID', canCancel: false });
    renderAt('/orders/o1', '/orders/:id', <MyOrderDetailPage />);
    expect(await screen.findByRole('link', { name: /Xác thực hóa đơn trên Blockchain/ })).toHaveAttribute('href', '/verify/DH-B9688D6A');
    expect(screen.queryByAltText('Mã QR chuyển khoản')).not.toBeInTheDocument();
  });
});
