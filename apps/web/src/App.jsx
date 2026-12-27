import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './auth/AuthContext.jsx';
import RequireAuth from './auth/RequireAuth.jsx';
import BooksPage from './features/books/BooksPage.jsx';
import TrashPage from './features/books/TrashPage.jsx';
import OrdersPage from './features/orders/OrdersPage.jsx';
import DashboardPage from './features/dashboard/DashboardPage.jsx';
import ReviewsPage from './features/reviews/ReviewsPage.jsx';
import SettingsPage from './features/settings/SettingsPage.jsx';
import UsersPage from './features/users/UsersPage.jsx';
import VerifyPage from './features/verify/VerifyPage.jsx';
import AdminLayout, { ADMIN_PERMISSIONS } from './layouts/AdminLayout.jsx';
import LoginPage from './pages/LoginPage.jsx';

/** Vào /admin -> chuyển tới trang đầu tiên mà tài khoản có quyền */
function AdminHome() {
  const { hasPermission } = useAuth();
  const first = [['DASHBOARD_VIEW', 'dashboard'], ['BOOK_MANAGE', 'books'], ['ORDER_MANAGE', 'orders'], ['REVIEW_MANAGE', 'reviews'], ['USER_MANAGE', 'users'], ['SETTINGS_MANAGE', 'settings']].find(([p]) => hasPermission(p));
  return <Navigate to={first?.[1] ?? 'dashboard'} replace />;
}

/** Mỗi trang con kiểm tra đúng quyền của nó (giống backend) */
const guard = (permission, page) => <RequireAuth permission={permission}>{page}</RequireAuth>;

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />

      {/* Trang CÔNG KHAI xác thực hóa đơn trên blockchain (không cần đăng nhập, mã QR trên hóa đơn trỏ tới đây) */}
      <Route path="/verify" element={<VerifyPage />} />
      <Route path="/verify/:code" element={<VerifyPage />} />

      {/* Khu quản trị: phải đăng nhập + có ít nhất 1 quyền quản trị (ADMIN, STAFF) */}
      <Route
        path="/admin"
        element={
          <RequireAuth permission={ADMIN_PERMISSIONS}>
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
      </Route>

      <Route path="*" element={<Navigate to="/admin" replace />} />
    </Routes>
  );
}
