import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import MaterialIcon from '../components/MaterialIcon.jsx';
import Button from '../components/ui/Button.jsx';
import { inputClass, labelClass } from '../components/ui/styles.js';
import { errorMessage } from '../lib/errors.js';
import MfaLoginStep from './MfaLoginStep.jsx';

const FEATURES = [
  { icon: 'inventory_2', text: 'Quản lý kho sách, nhập/xuất Excel, JSON, XML' },
  { icon: 'shield_lock', text: 'Phân quyền theo vai trò, bảo vệ phiên đăng nhập' },
  { icon: 'bolt', text: 'Phím tắt giúp thao tác nhanh hơn' },
];

const COPY = {
  shop: {
    title: 'Chào mừng trở lại',
    subtitle: 'Đăng nhập để mua sách và theo dõi đơn hàng của bạn.',
    home: '/',
    heroTitle: 'Đọc sách hay, mua sắm an toàn.',
    features: [
      { icon: 'menu_book', text: 'Hàng nghìn đầu sách, giao tận nơi' },
      { icon: 'qr_code_2', text: 'Thanh toán COD hoặc chuyển khoản VietQR' },
      { icon: 'verified', text: 'Hóa đơn điện tử xác thực bằng Blockchain' },
    ],
  },
  admin: {
    title: 'Đăng nhập quản trị',
    subtitle: 'Chỉ dành cho nhân viên (ADMIN / STAFF). Phiên này tách riêng với tài khoản khách hàng.',
    home: '/admin',
    heroTitle: 'Quản lý nhà sách gọn gàng, an toàn.',
    features: FEATURES,
  },
};

/**
 * Giai đoạn 7A: 2 trang đăng nhập riêng trên cùng 1 web, mỗi trang 1 phiên riêng.
 * - area="shop"  (/login)       : chỉ khách hàng; nhân viên được chỉ sang /admin/login (lỗi 1036)
 * - area="admin" (/admin/login) : chỉ nhân viên; khách bị từ chối (lỗi 1035)
 * Sau khi đăng nhập: quay lại trang đang xem dở (from), không có thì về trang chủ của khu.
 */
export default function LoginPage({ area = 'shop' }) {
  const copy = COPY[area];
  const { status, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState({ email: '', password: '' });
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  // Giai đoạn 6B: đúng mật khẩu nhưng cần thêm mã 2FA -> { mfaRequired | mfaSetupRequired, mfaToken }
  const [challenge, setChallenge] = useState(null);

  const from = location.state?.from;
  if (status === 'authenticated') return <Navigate to={from ?? copy.home} replace />;

  const handleSubmit = async (event) => {
    event.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const result = await login(form.email.trim(), form.password);
      if (result?.mfa) {
        setChallenge(result.mfa);
        setForm((current) => ({ ...current, password: '' }));
        return;
      }
      navigate(from ?? copy.home, { replace: true });
    } catch (err) {
      if (err.code === 1006) setError('Email hoặc mật khẩu không đúng');
      else if (err.code === 1036) setError('STAFF');
      else if (err.code === 1035) setError('Tài khoản này không có quyền vào khu quản trị.');
      else setError(errorMessage(err));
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
          <span className="text-lg font-bold">PP Bookstore</span>
        </div>
        <div className="relative max-w-md">
          {area === 'admin' ? (
            <span className="mb-4 inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold ring-1 ring-white/25">
              <MaterialIcon className="text-[16px]">admin_panel_settings</MaterialIcon>
              Khu quản trị
            </span>
          ) : null}
          <h2 className="text-4xl leading-tight font-bold">{copy.heroTitle}</h2>
          <ul className="mt-8 space-y-4">
            {copy.features.map((f) => (
              <li key={f.icon} className="flex items-center gap-3 text-blue-50">
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/10">
                  <MaterialIcon className="text-[20px]">{f.icon}</MaterialIcon>
                </span>
                {f.text}
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-sm text-blue-200">© PP Bookstore</p>
      </div>

      {/* Form đăng nhập (bước 1) hoặc bước 2FA (bước 2) */}
      <div className="flex items-center justify-center p-12">
        {challenge ? (
          <MfaLoginStep
            challenge={challenge}
            onDone={() => navigate(from ?? copy.home, { replace: true })}
            onRestart={(message) => {
              setChallenge(null);
              setError(message);
            }}
          />
        ) : (
          <form onSubmit={handleSubmit} className="w-full max-w-sm">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">{copy.title}</h1>
            <p className="mt-1 mb-8 text-sm text-slate-500">{copy.subtitle}</p>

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
                {error === 'STAFF' ? (
                  <span>
                    Tài khoản nhân viên không mua hàng ở cửa hàng.{' '}
                    <Link to="/admin/login" className="font-semibold underline">
                      Đăng nhập quản trị
                    </Link>
                  </span>
                ) : (
                  error
                )}
              </p>
            ) : null}

            <Button type="submit" variant="primary" icon="login" disabled={submitting} className="w-full">
              {submitting ? 'Đang đăng nhập...' : 'Đăng nhập'}
            </Button>
            {area === 'admin' ? (
              <p className="mt-5 text-center text-sm text-slate-500">
                <Link to="/" className="hover:text-blue-600">
                  Về cửa hàng
                </Link>
              </p>
            ) : (
              <p className="mt-5 text-center text-sm text-slate-500">
                Chưa có tài khoản?{' '}
                <Link to="/register" className="font-semibold text-blue-600 hover:underline">
                  Đăng ký
                </Link>
                {' · '}
                <Link to="/" className="hover:text-blue-600">
                  Về cửa hàng
                </Link>
              </p>
            )}
          </form>
        )}
      </div>
    </div>
  );
}
