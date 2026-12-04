import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import MaterialIcon from '../components/MaterialIcon.jsx';
import { initials } from '../lib/format.js';

const NAV_GROUPS = [
  {
    label: 'Quản lý kho',
    items: [
      { to: '/admin/books', end: true, icon: 'menu_book', label: 'Sách' },
      { to: '/admin/books/trash', end: false, icon: 'delete', label: 'Thùng rác' },
    ],
  },
];

const BREADCRUMBS = {
  '/admin/books': ['Quản lý kho', 'Sách'],
  '/admin/books/trash': ['Quản lý kho', 'Thùng rác'],
};

function Logo() {
  return (
    <Link to="/admin/books" className="flex items-center gap-3">
      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500 to-blue-700 text-white shadow-sm shadow-blue-600/30">
        <MaterialIcon className="text-[20px]" fill>
          auto_stories
        </MaterialIcon>
      </span>
      <span className="leading-tight">
        <span className="block text-sm font-bold text-slate-900">N&amp;P Bookstore</span>
        <span className="block text-[11px] font-medium text-slate-500">Bảng quản trị</span>
      </span>
    </Link>
  );
}

function Sidebar({ user, onLogout }) {
  const roleNames = (user?.roles ?? []).map((r) => r.name).join(', ');
  return (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center px-5">
        <Logo />
      </div>

      <nav className="flex-1 space-y-6 overflow-y-auto px-3 py-4">
        {NAV_GROUPS.map((group) => (
          <div key={group.label}>
            <p className="px-3 pb-2 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">{group.label}</p>
            <div className="space-y-1">
              {group.items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    `group flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition ${
                      isActive ? 'bg-blue-50 text-blue-700' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      <MaterialIcon fill={isActive} className={`text-[20px] ${isActive ? 'text-blue-600' : 'text-slate-400 group-hover:text-slate-600'}`}>
                        {item.icon}
                      </MaterialIcon>
                      {item.label}
                    </>
                  )}
                </NavLink>
              ))}
            </div>
          </div>
        ))}
      </nav>

      <div className="border-t border-slate-200 p-3">
        <div className="flex items-center gap-3 rounded-xl p-2">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blue-100 text-xs font-bold text-blue-700">
            {initials(user?.fullName || user?.email)}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-slate-900">{user?.fullName || 'Quản trị viên'}</p>
            <p className="truncate text-xs text-slate-500" title={user?.email}>
              {roleNames || user?.email}
            </p>
          </div>
          <button type="button" title="Đăng xuất" aria-label="Đăng xuất" className="rounded-lg p-2 text-slate-400 transition hover:bg-red-50 hover:text-red-600" onClick={onLogout}>
            <MaterialIcon className="text-[20px]">logout</MaterialIcon>
          </button>
        </div>
      </div>
    </div>
  );
}

/** Khung trang quản trị (chỉ dành cho màn hình máy tính): sidebar trái cố định + thanh trên cùng */
export default function AdminLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [quickSearch, setQuickSearch] = useState('');

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  // Tìm nhanh ở thanh trên cùng -> mở trang Sách với từ khóa
  const handleQuickSearch = (event) => {
    event.preventDefault();
    const q = quickSearch.trim();
    navigate(q ? `/admin/books?q=${encodeURIComponent(q)}` : '/admin/books');
    setQuickSearch('');
  };

  const crumbs = BREADCRUMBS[location.pathname] ?? ['Quản trị'];

  return (
    <div className="min-h-screen min-w-[1200px] bg-slate-50 text-slate-900">
      <aside className="fixed inset-y-0 left-0 z-40 w-64 border-r border-slate-200 bg-white">
        <Sidebar user={user} onLogout={handleLogout} />
      </aside>


      <div className="pl-64">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-slate-200 bg-white/85 px-8 backdrop-blur">

          <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-sm">
            {crumbs.map((crumb, index) => (
              <span key={crumb} className="flex items-center gap-1.5">
                {index > 0 ? <MaterialIcon className="text-[16px] text-slate-300">chevron_right</MaterialIcon> : null}
                <span className={index === crumbs.length - 1 ? 'font-semibold text-slate-900' : 'text-slate-500'}>{crumb}</span>
              </span>
            ))}
          </nav>

          <form onSubmit={handleQuickSearch} className="ml-auto w-full max-w-xs" role="search">
            <label className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm transition focus-within:border-blue-500 focus-within:bg-white focus-within:ring-4 focus-within:ring-blue-500/10">
              <MaterialIcon className="text-[18px] text-slate-400">search</MaterialIcon>
              <input
                aria-label="Tìm sách nhanh"
                placeholder="Tìm sách nhanh..."
                className="w-full bg-transparent outline-none placeholder:text-slate-400"
                value={quickSearch}
                onChange={(e) => setQuickSearch(e.target.value)}
              />
              <kbd className="rounded border border-slate-200 bg-white px-1.5 font-sans text-[10px] text-slate-400">Enter</kbd>
            </label>
          </form>

          <span className="ml-auto flex h-9 w-9 items-center justify-center rounded-full bg-blue-100 text-xs font-bold text-blue-700" title={user?.email}>
            {initials(user?.fullName || user?.email)}
          </span>
        </header>

        <main className="mx-auto max-w-7xl px-8 py-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
