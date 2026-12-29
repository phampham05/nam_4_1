import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext.jsx';
import MaterialIcon from '../../components/MaterialIcon.jsx';
import { useClickOutside } from '../../hooks/useClickOutside.js';
import { initials } from '../../lib/format.js';
import { useCart } from './CartContext.jsx';
import { shopApi } from './shopApi.js';

const navClass = ({ isActive }) =>
  `rounded-lg px-3 py-2 text-sm font-medium transition ${isActive ? 'bg-blue-50 text-blue-700' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'}`;

function AccountMenu() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const ref = useClickOutside(() => setOpen(false), open);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-label="Tài khoản"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-slate-100"
      >
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-blue-100 text-xs font-bold text-blue-700">{initials(user.fullName || user.email)}</span>
        <span className="max-w-[160px] truncate text-sm font-medium text-slate-700">{user.fullName || user.email}</span>
        <MaterialIcon className="text-[18px] text-slate-400">expand_more</MaterialIcon>
      </button>
      {open ? (
        <div role="menu" className="absolute right-0 z-30 mt-1 w-56 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-lg">
          {[
            ['/account', 'person', 'Tài khoản của tôi'],
            ['/orders', 'receipt_long', 'Đơn hàng của tôi'],
          ].map(([to, icon, label]) => (
            <Link key={to} to={to} role="menuitem" onClick={() => setOpen(false)} className="flex items-center gap-2.5 px-3.5 py-2 text-sm text-slate-700 hover:bg-slate-50">
              <MaterialIcon className="text-[18px] text-slate-400">{icon}</MaterialIcon>
              {label}
            </Link>
          ))}
          <button
            type="button"
            role="menuitem"
            onClick={async () => {
              setOpen(false);
              await logout();
              navigate('/');
            }}
            className="flex w-full items-center gap-2.5 border-t border-slate-100 px-3.5 py-2 text-left text-sm text-red-600 hover:bg-red-50"
          >
            <MaterialIcon className="text-[18px]">logout</MaterialIcon>
            Đăng xuất
          </button>
        </div>
      ) : null}
    </div>
  );
}

/**
 * Khung giao diện KHÁCH HÀNG: header (logo, tìm sách, giỏ hàng, tài khoản) + nội dung + footer.
 * Chỉ dành cho máy tính (không responsive).
 */
export default function ShopLayout() {
  const { status } = useAuth();
  const { cart } = useCart();
  const navigate = useNavigate();
  const location = useLocation();
  const [keyword, setKeyword] = useState(() => new URLSearchParams(location.search).get('q') ?? '');
  const [store, setStore] = useState(null);

  useEffect(() => {
    shopApi.publicSettings().then(setStore).catch(() => setStore(null));
  }, []);

  const search = (event) => {
    event.preventDefault();
    const q = keyword.trim();
    navigate(q ? `/?q=${encodeURIComponent(q)}` : '/');
  };

  return (
    <div className="flex min-h-screen min-w-[1100px] flex-col bg-slate-50">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-5 px-6 py-3">
          <Link to="/" className="flex shrink-0 items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-600 text-white">
              <MaterialIcon fill className="text-[20px]">auto_stories</MaterialIcon>
            </span>
            <span className="text-lg font-bold text-slate-900">PP Bookstore</span>
          </Link>
          <nav className="flex items-center gap-1">
            <NavLink to="/" end className={navClass}>
              Sách
            </NavLink>
            <NavLink to="/verify" className={navClass}>
              Xác thực hóa đơn
            </NavLink>
          </nav>
          <form onSubmit={search} className="flex flex-1 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 focus-within:border-blue-500 focus-within:bg-white">
            <MaterialIcon className="text-[20px] text-slate-400">search</MaterialIcon>
            <input
              type="search"
              aria-label="Tìm sách"
              placeholder="Tìm theo tên sách, tác giả..."
              className="w-full bg-transparent text-sm outline-none"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
            />
          </form>
          <Link to="/cart" aria-label={`Giỏ hàng (${cart.totalQuantity})`} className="relative flex h-10 w-10 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100">
            <MaterialIcon>shopping_cart</MaterialIcon>
            {cart.totalQuantity > 0 ? (
              <span className="absolute -top-0.5 -right-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1 text-[11px] font-bold text-white">
                {cart.totalQuantity > 99 ? '99+' : cart.totalQuantity}
              </span>
            ) : null}
          </Link>
          {status === 'authenticated' ? (
            <AccountMenu />
          ) : (
            <div className="flex items-center gap-2">
              <Link to="/login" state={{ from: location.pathname + location.search }} className="rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100">
                Đăng nhập
              </Link>
              <Link to="/register" className="rounded-lg bg-blue-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-blue-700">
                Đăng ký
              </Link>
            </div>
          )}
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-8">
        <Outlet />
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5 text-sm text-slate-500">
          <span>
            © {store?.storeName || 'PP Bookstore'}
            {store?.officeAddress ? ` · ${store.officeAddress}` : ''}
            {store?.supportPhone ? ` · Hotline ${store.supportPhone}` : ''}
          </span>
          <span className="flex items-center gap-5">
            <span className="flex items-center gap-1.5">
              <MaterialIcon className="text-[16px] text-blue-600">verified</MaterialIcon>
              Hóa đơn điện tử được xác thực trên Blockchain
            </span>
            {/* Khu quản trị có trang đăng nhập + phiên riêng (Giai đoạn 7A) */}
            <Link to="/admin/login" className="flex items-center gap-1 hover:text-blue-600">
              <MaterialIcon className="text-[16px]">admin_panel_settings</MaterialIcon>
              Đăng nhập quản trị
            </Link>
          </span>
        </div>
      </footer>
    </div>
  );
}
