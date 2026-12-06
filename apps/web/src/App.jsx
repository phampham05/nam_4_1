import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './auth/AuthContext.jsx';
import RequireAuth from './auth/RequireAuth.jsx';
import BooksPage from './features/books/BooksPage.jsx';
import TrashPage from './features/books/TrashPage.jsx';
import OrdersPage from './features/orders/OrdersPage.jsx';
import AdminLayout, { ADMIN_PERMISSIONS } from './layouts/AdminLayout.jsx';
import LoginPage from './pages/LoginPage.jsx';

/** Vào /admin -> chuyển tới trang đầu tiên mà tài khoản có quyền */
function AdminHome() {
  const { hasPermission } = useAuth();
  return <Navigate to={hasPermission('BOOK_MANAGE') ? 'books' : 'orders'} replace />;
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
        <Route path="books" element={guard('BOOK_MANAGE', <BooksPage />)} />
        <Route path="books/trash" element={guard('BOOK_MANAGE', <TrashPage />)} />
        <Route path="orders" element={guard('ORDER_MANAGE', <OrdersPage />)} />
      </Route>

      {/* Trang dành cho khách sẽ được gộp vào ở Giai đoạn 4 */}
      <Route path="*" element={<Navigate to="/admin" replace />} />
    </Routes>
  );
}
