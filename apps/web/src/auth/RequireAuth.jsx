import { Navigate, useLocation } from 'react-router-dom';
import MaterialIcon from '../components/MaterialIcon.jsx';
import Button from '../components/ui/Button.jsx';
import { useAuth } from './AuthContext.jsx';

/**
 * Bảo vệ route ở giao diện: chưa đăng nhập -> chuyển tới /login; thiếu quyền -> báo 403.
 * Lưu ý: đây chỉ để trải nghiệm người dùng tốt hơn. Bảo mật thật nằm ở backend
 * (mọi API quản trị đều kiểm tra token + quyền).
 */
export default function RequireAuth({ permission, loginPath = '/login', children }) {
  // permission: 1 quyền (chuỗi) hoặc danh sách quyền -> chỉ cần có 1 trong số đó
  const { status, hasPermission, logout } = useAuth();
  const location = useLocation();

  if (status === 'loading') {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-slate-50 text-sm text-slate-500">
        <MaterialIcon className="animate-spin text-3xl text-blue-600">progress_activity</MaterialIcon>
        Đang kiểm tra đăng nhập...
      </div>
    );
  }

  if (status !== 'authenticated') {
    return <Navigate to={loginPath} replace state={{ from: location.pathname + location.search }} />;
  }

  const required = permission ? [].concat(permission) : [];
  if (required.length > 0 && !required.some((p) => hasPermission(p))) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-slate-50 px-6 text-center">
        <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-red-50 text-red-500">
          <MaterialIcon className="text-4xl">block</MaterialIcon>
        </span>
        <h1 className="text-2xl font-bold text-slate-900">Không có quyền truy cập</h1>
        <p className="max-w-sm text-sm text-slate-500">Tài khoản của bạn không có quyền vào trang quản trị này. Hãy liên hệ quản trị viên nếu cần cấp quyền.</p>
        {/* Phải đăng xuất trước, nếu không trang đăng nhập sẽ tự chuyển ngược lại đây */}
        <Button variant="primary" onClick={logout}>
          Đăng xuất và về trang đăng nhập
        </Button>
      </div>
    );
  }

  return children;
}
