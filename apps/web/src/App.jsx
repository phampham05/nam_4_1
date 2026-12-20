import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './auth/AuthContext.jsx';
import RequireAuth from './auth/RequireAuth.jsx';
import BooksPage from './features/books/BooksPage.jsx';
import TrashPage from './features/books/TrashPage.jsx';
import OrdersPage from './features/orders/OrdersPage.jsx';
import DashboardPage from './features/dashboard/DashboardPage.jsx';
import { ContactsPage, ReviewsPage } from './features/dashboard/InboxPages.jsx';
import { BookPage, ContactPage, ShopPage } from './features/shop/ShopPages.jsx';
import { SettingsPage, UsersPage } from './features/system/SystemPages.jsx';
import AdminLayout, { ADMIN_PERMISSIONS } from './layouts/AdminLayout.jsx';
import LoginPage from './pages/LoginPage.jsx';

/** Vào /admin -> chuyển tới trang đầu tiên mà tài khoản có quyền */
function AdminHome() {
  const { hasPermission } = useAuth();
  const first = [['DASHBOARD_VIEW', 'dashboard'], ['BOOK_MANAGE', 'books'], ['ORDER_MANAGE', 'orders'], ['REVIEW_MANAGE', 'reviews'], ['USER_MANAGE', 'users'], ['SETTINGS_MANAGE', 'settings']].find(([p]) => hasPermission(p));
  return <Navigate to={first?.[1] ?? 'contacts'} replace />;
}

/** Mỗi trang con kiểm tra đúng quyền của nó (giống backend) */
const guard = (permission, page) => <RequireAuth permission={permission}>{page}</RequireAuth>;

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />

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
        <Route path="contacts" element={guard('CONTACT_MANAGE', <ContactsPage />)} />
        <Route path="books" element={guard('BOOK_MANAGE', <BooksPage />)} />
        <Route path="books/trash" element={guard('BOOK_MANAGE', <TrashPage />)} />
        <Route path="orders" element={guard('ORDER_MANAGE', <OrdersPage />)} />
      </Route>

      {/* Trang khách tối giản, sẽ gộp đầy đủ ở Giai đoạn 4 */}
      <Route path="/shop" element={<ShopPage />} />
      <Route path="/shop/:id" element={<BookPage />} />
      <Route path="/contact" element={<ContactPage />} />
      <Route path="*" element={<Navigate to="/admin" replace />} />
    </Routes>
  );
}
