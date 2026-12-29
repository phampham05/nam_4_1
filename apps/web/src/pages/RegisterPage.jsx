import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import MaterialIcon from '../components/MaterialIcon.jsx';
import Button from '../components/ui/Button.jsx';
import { inputClass, labelClass } from '../components/ui/styles.js';
import { shopApi } from '../features/shop/shopApi.js';
import { errorMessage } from '../lib/errors.js';

/** Đăng ký tài khoản khách hàng -> tự đăng nhập -> về cửa hàng */
export default function RegisterPage() {
  const { status, login } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ fullName: '', email: '', password: '', confirm: '' });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (status === 'authenticated') return <Navigate to="/" replace />;
  const update = (name) => (event) => setForm((current) => ({ ...current, [name]: event.target.value }));

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    if (form.password !== form.confirm) {
      setError('Mật khẩu nhập lại không khớp');
      return;
    }
    setSubmitting(true);
    try {
      const email = form.email.trim();
      await shopApi.register({ email, password: form.password, fullName: form.fullName.trim() || undefined });
      await login(email, form.password);
      navigate('/', { replace: true });
    } catch (err) {
      setError(errorMessage(err));
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen min-w-[1024px] items-center justify-center bg-slate-50 p-8">
      <form onSubmit={submit} className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <Link to="/" className="mb-6 flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-600 text-white">
            <MaterialIcon fill className="text-[20px]">auto_stories</MaterialIcon>
          </span>
          <span className="text-lg font-bold text-slate-900">PP Bookstore</span>
        </Link>
        <h1 className="text-2xl font-bold text-slate-900">Tạo tài khoản</h1>
        <p className="mt-1 mb-6 text-sm text-slate-500">Mua sách và theo dõi đơn hàng của bạn.</p>
        <div className="space-y-4">
          <label className="block">
            <span className={labelClass}>Họ tên</span>
            <input className={inputClass} maxLength={255} autoComplete="name" value={form.fullName} onChange={update('fullName')} />
          </label>
          <label className="block">
            <span className={labelClass}>Email</span>
            <input className={inputClass} type="email" required autoComplete="username" value={form.email} onChange={update('email')} />
          </label>
          <label className="block">
            <span className={labelClass}>Mật khẩu</span>
            <input className={inputClass} type="password" required minLength={8} maxLength={72} autoComplete="new-password" value={form.password} onChange={update('password')} />
            <span className="mt-1 block text-xs text-slate-500">Tối thiểu 8 ký tự, gồm cả chữ và số.</span>
          </label>
          <label className="block">
            <span className={labelClass}>Nhập lại mật khẩu</span>
            <input className={inputClass} type="password" required autoComplete="new-password" value={form.confirm} onChange={update('confirm')} />
          </label>
        </div>
        {error ? (
          <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
            {error}
          </p>
        ) : null}
        <Button type="submit" variant="primary" icon="person_add" className="mt-6 w-full" disabled={submitting}>
          {submitting ? 'Đang tạo tài khoản...' : 'Đăng ký'}
        </Button>
        <p className="mt-4 text-center text-sm text-slate-500">
          Đã có tài khoản?{' '}
          <Link to="/login" className="font-semibold text-blue-600 hover:underline">
            Đăng nhập
          </Link>
        </p>
      </form>
    </div>
  );
}
