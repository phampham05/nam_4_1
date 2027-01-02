import { Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './auth/AuthContext.jsx';
import RequireAuth from './auth/RequireAuth.jsx';
import BooksPage from './features/books/BooksPage.jsx';
import TrashPage from './features/books/TrashPage.jsx';
import OrdersPage from './features/orders/OrdersPage.jsx';
import BankTransactionsPage from './features/payments/BankTransactionsPage.jsx';
import DashboardPage from './features/dashboard/DashboardPage.jsx';
import ReviewsPage from './features/reviews/ReviewsPage.jsx';
import SettingsPage from './features/settings/SettingsPage.jsx';
import UsersPage from './features/users/UsersPage.jsx';
import VerifyPage from './features/verify/VerifyPage.jsx';
import SecurityPage from './features/mfa/SecurityPage.jsx';
import AdminLayout, { ADMIN_PERMISSIONS } from './layouts/AdminLayout.jsx';
import AccountPage from './features/shop/AccountPage.jsx';
import BookDetailPage from './features/shop/BookDetailPage.jsx';
import { CartProvider } from './features/shop/CartContext.jsx';
import CartPage from './features/shop/CartPage.jsx';
import CheckoutPage from './features/shop/CheckoutPage.jsx';
import MyOrderDetailPage from './features/shop/MyOrderDetailPage.jsx';
import MyOrdersPage from './features/shop/MyOrdersPage.jsx';
import ShopHomePage from './features/shop/ShopHomePage.jsx';
import ShopLayout from './features/shop/ShopLayout.jsx';
import LoginPage from './pages/LoginPage.jsx';
import RegisterPage from './pages/RegisterPage.jsx';

/** Vào /admin -> chuyển tới trang đầu tiên mà tài khoản có quyền */
function AdminHome() {
  const { hasPermission } = useAuth();
  const first = [['DASHBOARD_VIEW', 'dashboard'], ['BOOK_MANAGE', 'books'], ['ORDER_MANAGE', 'orders'], ['REVIEW_MANAGE', 'reviews'], ['USER_MANAGE', 'users'], ['SETTINGS_MANAGE', 'settings']].find(([p]) => hasPermission(p));
  return <Navigate to={first?.[1] ?? 'dashboard'} replace />;
}

/** Mỗi trang con kiểm tra đúng quyền của nó (giống backend) */
const guard = (permission, page) => (
  <RequireAuth permission={permission} loginPath="/admin/login">
    {page}
  </RequireAuth>
);

/**
 * Giai đoạn 7A: 2 khu, mỗi khu 1 phiên đăng nhập riêng (cookie refresh riêng).
 * Mở tab khách (/) và tab quản trị (/admin) cùng lúc trong 1 trình duyệt được.
 */
function ShopArea() {
  return (
    <AuthProvider area="shop">
      <CartProvider>
        <Outlet />
      </CartProvider>
    </AuthProvider>
  );
}

function AdminArea() {
  return (
    <AuthProvider area="admin">
      <Outlet />
    </AuthProvider>
  );
}

/** Trang khách cần đăng nhập (không cần quyền quản trị) */
const signedIn = (page) => <RequireAuth>{page}</RequireAuth>;

export default function App() {
  return (
    <Routes>
      {/* ===== Khu QUẢN TRỊ: chỉ nhân viên (ADMIN, STAFF), đăng nhập ở /admin/login ===== */}
      <Route path="/admin" element={<AdminArea />}>
        <Route path="login" element={<LoginPage area="admin" />} />
        <Route
          element={
            <RequireAuth permission={ADMIN_PERMISSIONS} loginPath="/admin/login">
              <AdminLayout />
            </RequireAuth>
          }
        >
          <Route index element={<AdminHome />} />
          <Route path="dashboard" element={guard('DASHBOARD_VIEW', <DashboardPage />)} />
          <Route path="reviews" element={guard('REVIEW_MANAGE', <ReviewsPage />)} />
          <Route path="users" element={guard('USER_MANAGE', <UsersPage />)} />
          <Route path="settings" element={guard('SETTINGS_MANAGE', <SettingsPage />)} />
          <Route path="books" element={guard('BOOK_MANAGE', <BooksPage />)} />
          <Route path="books/trash" element={guard('BOOK_MANAGE', <TrashPage />)} />
          <Route path="orders" element={guard('ORDER_MANAGE', <OrdersPage />)} />
          <Route path="payments" element={guard('ORDER_MANAGE', <BankTransactionsPage />)} />
          <Route path="security" element={<SecurityPage />} />
        </Route>
      </Route>

      {/* ===== Khu KHÁCH HÀNG: chỉ tài khoản khách, đăng nhập ở /login ===== */}
      <Route element={<ShopArea />}>
        <Route path="/login" element={<LoginPage area="shop" />} />
        <Route path="/register" element={<RegisterPage />} />

        <Route element={<ShopLayout />}>
          <Route index element={<ShopHomePage />} />
          <Route path="books/:id" element={<BookDetailPage />} />
          <Route path="cart" element={signedIn(<CartPage />)} />
          <Route path="checkout" element={signedIn(<CheckoutPage />)} />
          <Route path="orders" element={signedIn(<MyOrdersPage />)} />
          <Route path="orders/:id" element={signedIn(<MyOrderDetailPage />)} />
          <Route path="account" element={signedIn(<AccountPage />)} />
        </Route>

        {/* Trang CÔNG KHAI xác thực hóa đơn trên blockchain (không cần đăng nhập, mã QR trên hóa đơn trỏ tới đây) */}
        <Route path="/verify" element={<VerifyPage />} />
        <Route path="/verify/:code" element={<VerifyPage />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
