import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import MaterialIcon from '../components/MaterialIcon.jsx';
import Button from '../components/ui/Button.jsx';
import { inputClass, labelClass } from '../components/ui/styles.js';
import { errorMessage } from '../lib/errors.js';

const FEATURES = [
  { icon: 'inventory_2', text: 'Quản lý kho sách, nhập/xuất Excel, JSON, XML' },
  { icon: 'shield_lock', text: 'Phân quyền theo vai trò, bảo vệ phiên đăng nhập' },
  { icon: 'bolt', text: 'Phím tắt giúp thao tác nhanh hơn' },
];

export default function LoginPage() {
  const { status, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState({ email: '', password: '' });
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const redirectTo = location.state?.from ?? '/admin/books';
  if (status === 'authenticated') return <Navigate to={redirectTo} replace />;

  const handleSubmit = async (event) => {
    event.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      await login(form.email.trim(), form.password);
      navigate(redirectTo, { replace: true });
    } catch (err) {
      setError(err.code === 1006 ? 'Email hoặc mật khẩu không đúng' : errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const update = (field) => (event) => setForm((current) => ({ ...current, [field]: event.target.value }));

  return (
    <div className="grid min-h-screen min-w-[1024px] grid-cols-2 bg-white">
      {/* Cột giới thiệu (ẩn trên điện thoại) */}
      <div className="relative overflow-hidden bg-gradient-to-br from-blue-600 via-blue-700 to-indigo-800 flex flex-col justify-between p-12 text-white">
        <div className="absolute -top-24 -right-24 h-80 w-80 rounded-full bg-white/10 blur-2xl" />
        <div className="absolute -bottom-32 -left-16 h-96 w-96 rounded-full bg-indigo-400/20 blur-3xl" />
        <div className="relative flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/25">
            <MaterialIcon fill>auto_stories</MaterialIcon>
          </span>
          <span className="text-lg font-bold">N&amp;P Bookstore</span>
        </div>
        <div className="relative max-w-md">
          <h2 className="text-4xl leading-tight font-bold">Quản lý nhà sách gọn gàng, an toàn.</h2>
          <ul className="mt-8 space-y-4">
            {FEATURES.map((f) => (
              <li key={f.icon} className="flex items-center gap-3 text-blue-50">
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/10">
                  <MaterialIcon className="text-[20px]">{f.icon}</MaterialIcon>
                </span>
                {f.text}
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-sm text-blue-200">© N&amp;P Bookstore</p>
      </div>

      {/* Form đăng nhập */}
      <div className="flex items-center justify-center p-12">
        <form onSubmit={handleSubmit} className="w-full max-w-sm">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Chào mừng trở lại</h1>
          <p className="mt-1 mb-8 text-sm text-slate-500">Đăng nhập để vào trang quản trị.</p>

          <label className="mb-4 block">
            <span className={labelClass}>Email</span>
            <input className={inputClass} type="email" autoComplete="username" placeholder="ban@vidu.com" required value={form.email} onChange={update('email')} />
          </label>
          <label className="mb-6 block">
            <span className={labelClass}>Mật khẩu</span>
            <span className="relative block">
              <input className={`${inputClass} pr-11`} type={showPassword ? 'text' : 'password'} autoComplete="current-password" required value={form.password} onChange={update('password')} />
              <button
                type="button"
                aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-slate-400 hover:text-slate-700"
                onClick={() => setShowPassword((s) => !s)}
              >
                <MaterialIcon className="text-[20px]">{showPassword ? 'visibility_off' : 'visibility'}</MaterialIcon>
              </button>
            </span>
          </label>

          {error ? (
            <p role="alert" className="mb-4 flex items-center gap-2 rounded-lg bg-red-50 px-3.5 py-2.5 text-sm text-red-700 ring-1 ring-red-100">
              <MaterialIcon className="text-[18px]">error</MaterialIcon>
              {error}
            </p>
          ) : null}

          <Button type="submit" variant="primary" icon="login" disabled={submitting} className="w-full">
            {submitting ? 'Đang đăng nhập...' : 'Đăng nhập'}
          </Button>
        </form>
      </div>
    </div>
  );
}
