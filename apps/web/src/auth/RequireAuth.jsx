import { Navigate, useLocation } from 'react-router-dom';
import MaterialIcon from '../components/MaterialIcon.jsx';
import { useAuth } from './AuthContext.jsx';

/**
 * Bảo vệ route ở giao diện: chưa đăng nhập -> chuyển tới /login; thiếu quyền -> báo 403.
 * Lưu ý: đây chỉ để trải nghiệm người dùng tốt hơn. Bảo mật thật nằm ở backend
 * (mọi API quản trị đều kiểm tra token + quyền).
 */
export default function RequireAuth({ permission, children }) {
  const { status, hasPermission } = useAuth();
  const location = useLocation();

  if (status === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center text-slate-500">
        <MaterialIcon className="mr-2 animate-spin">progress_activity</MaterialIcon>
        Đang kiểm tra đăng nhập...
      </div>
    );
  }

  if (status !== 'authenticated') {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  if (permission && !hasPermission(permission)) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 text-center">
        <MaterialIcon className="text-5xl text-red-500">block</MaterialIcon>
        <h1 className="text-2xl font-bold text-slate-900">Không có quyền truy cập</h1>
        <p className="text-slate-500">Tài khoản của bạn không có quyền vào trang quản trị này.</p>
      </div>
    );
  }

  return children;
}
