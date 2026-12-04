import { Navigate, Route, Routes } from 'react-router-dom';
import RequireAuth from './auth/RequireAuth.jsx';
import BooksPage from './features/books/BooksPage.jsx';
import TrashPage from './features/books/TrashPage.jsx';
import AdminLayout from './layouts/AdminLayout.jsx';
import LoginPage from './pages/LoginPage.jsx';

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />

      {/* Khu quản trị: phải đăng nhập + có quyền BOOK_MANAGE (ADMIN, STAFF) */}
      <Route
        path="/admin"
        element={
          <RequireAuth permission="BOOK_MANAGE">
            <AdminLayout />
          </RequireAuth>
        }
      >
        <Route index element={<Navigate to="books" replace />} />
        <Route path="books" element={<BooksPage />} />
        <Route path="books/trash" element={<TrashPage />} />
      </Route>

      {/* Trang dành cho khách sẽ được gộp vào ở Giai đoạn 4 */}
      <Route path="*" element={<Navigate to="/admin/books" replace />} />
    </Routes>
  );
}
