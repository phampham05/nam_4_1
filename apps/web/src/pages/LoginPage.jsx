import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import MaterialIcon from '../components/MaterialIcon.jsx';
import { errorMessage } from '../lib/errors.js';

export default function LoginPage() {
  const { status, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState({ email: '', password: '' });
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
  const inputClass =
    'w-full rounded-lg border-none bg-slate-100 px-4 py-3 text-slate-900 outline-none placeholder:text-slate-400 focus:bg-white focus:ring-2 focus:ring-blue-500/20';

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
      <form onSubmit={handleSubmit} className="w-full max-w-sm rounded-xl border border-slate-100 bg-white p-8 shadow-[0px_12px_40px_rgba(0,0,0,0.06)]">
        <div className="mb-8 text-center">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">BookStore</h1>
          <p className="mt-1 text-sm text-slate-500">Đăng nhập trang quản trị</p>
        </div>

        <label className="mb-4 block">
          <span className="mb-2 block px-1 text-xs font-semibold text-slate-500">Email</span>
          <input className={inputClass} type="email" autoComplete="username" required value={form.email} onChange={update('email')} />
        </label>
        <label className="mb-6 block">
          <span className="mb-2 block px-1 text-xs font-semibold text-slate-500">Mật khẩu</span>
          <input className={inputClass} type="password" autoComplete="current-password" required value={form.password} onChange={update('password')} />
        </label>

        {error ? <p role="alert" className="mb-4 rounded-lg border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p> : null}

        <button type="submit" disabled={submitting} className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 py-3 font-semibold text-white shadow-lg shadow-blue-600/20 hover:bg-blue-700 disabled:opacity-60">
          <MaterialIcon>login</MaterialIcon>
          {submitting ? 'Đang đăng nhập...' : 'Đăng nhập'}
        </button>
      </form>
    </div>
  );
}
