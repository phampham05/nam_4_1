import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import MaterialIcon from '../components/MaterialIcon.jsx';
import { initials } from '../lib/format.js';

/** Menu bên trái: mỗi mục cần 1 quyền, không có quyền thì ẩn mục đó */
const NAV_GROUPS = [
  {
    label: 'Thống kê',
    items: [{ to: '/admin/dashboard', end: false, icon: 'dashboard', label: 'Tổng quan', permission: 'DASHBOARD_VIEW' }],
  },
  {
    label: 'Khách hàng',
    items: [{ to: '/admin/reviews', end: false, icon: 'star', label: 'Đánh giá', permission: 'REVIEW_MANAGE' }],
  },
  {
    label: 'Quản lý kho',
    items: [
      { to: '/admin/books', end: true, icon: 'menu_book', label: 'Sách', permission: 'BOOK_MANAGE' },
      { to: '/admin/books/trash', end: false, icon: 'delete', label: 'Thùng rác', permission: 'BOOK_MANAGE' },
    ],
  },
  {
    label: 'Bán hàng',
    items: [
      { to: '/admin/orders', end: false, icon: 'receipt_long', label: 'Đơn hàng', permission: 'ORDER_MANAGE' },
      // Giai đoạn 7B: giao dịch SePay báo về qua webhook
      { to: '/admin/payments', end: false, icon: 'account_balance', label: 'Giao dịch ngân hàng', permission: 'ORDER_MANAGE' },
    ],
  },
  {
    label: 'Hệ thống',
    items: [
      { to: '/admin/users', end: false, icon: 'group', label: 'Người dùng', permission: 'USER_MANAGE' },
      { to: '/admin/settings', end: false, icon: 'settings', label: 'Cài đặt', permission: 'SETTINGS_MANAGE' },
      // Giai đoạn 6B: mọi nhân viên tự quản lý xác thực 2 lớp của mình (permission null = ai vào khu quản trị cũng thấy)
      { to: '/admin/security', end: false, icon: 'shield_lock', label: 'Bảo mật tài khoản', permission: null },
    ],
  },
];

/** Có ít nhất 1 quyền trong danh sách này mới vào được khu quản trị */
export const ADMIN_PERMISSIONS = ['DASHBOARD_VIEW', 'BOOK_MANAGE', 'ORDER_MANAGE', 'REVIEW_MANAGE', 'USER_MANAGE', 'SETTINGS_MANAGE'];

const BREADCRUMBS = {
  '/admin/users': ['Hệ thống', 'Người dùng'],
  '/admin/settings': ['Hệ thống', 'Cài đặt'],
  '/admin/security': ['Hệ thống', 'Bảo mật tài khoản'],
  '/admin/dashboard': ['Thống kê', 'Tổng quan'],
  '/admin/reviews': ['Khách hàng', 'Đánh giá'],
  '/admin/books': ['Quản lý kho', 'Sách'],
  '/admin/books/trash': ['Quản lý kho', 'Thùng rác'],
  '/admin/orders': ['Bán hàng', 'Đơn hàng'],
};

/** Ô tìm nhanh trên thanh trên cùng: đang ở trang Đơn hàng thì tìm đơn, còn lại tìm sách */
const quickSearchTarget = (pathname) =>
  pathname.startsWith('/admin/orders')
    ? { path: '/admin/orders', placeholder: 'Tìm đơn nhanh...' }
    : { path: '/admin/books', placeholder: 'Tìm sách nhanh...' };

const SIDEBAR_STORAGE_KEY = 'np.admin.sidebarCollapsed';

function readCollapsed() {
  try {
    const saved = window.localStorage.getItem(SIDEBAR_STORAGE_KEY);
    if (saved !== null) return saved === '1';
  } catch {
    /* trình duyệt chặn localStorage -> dùng mặc định */
  }
  // Chưa chọn lần nào: màn hình nhỏ (laptop 13 inch, < 1280px) thì thu gọn sẵn để bảng có thêm chỗ
  return window.innerWidth < 1280;
}

function Logo({ collapsed }) {
  return (
    <Link to="/admin/books" className="flex items-center gap-3" title="PP Bookstore">
      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500 to-blue-700 text-white shadow-sm shadow-blue-600/30">
        <MaterialIcon className="text-[20px]" fill>
          auto_stories
        </MaterialIcon>
      </span>
      {collapsed ? null : (
        <span className="leading-tight whitespace-nowrap">
          <span className="block text-sm font-bold text-slate-900">PP Bookstore</span>
          <span className="block text-[11px] font-medium text-slate-500">Bảng quản trị</span>
        </span>
      )}
    </Link>
  );
}

function Sidebar({ user, onLogout, collapsed, canSee }) {
  const roleNames = (user?.roles ?? []).map((r) => r.name).join(', ');
  return (
    <div className="flex h-full flex-col">
      <div className={`flex h-16 items-center ${collapsed ? 'justify-center' : 'px-5'}`}>
        <Logo collapsed={collapsed} />
      </div>

      <nav className="flex-1 space-y-6 overflow-y-auto px-3 py-4">
        {NAV_GROUPS.map((group) => ({ ...group, items: group.items.filter((item) => !item.permission || canSee(item.permission)) }))
          .filter((group) => group.items.length > 0)
          .map((group) => (
          <div key={group.label}>
            {collapsed ? (
              <div className="mx-3 mb-2 border-t border-slate-200" />
            ) : (
              <p className="px-3 pb-2 text-[11px] font-semibold tracking-wider whitespace-nowrap text-slate-400 uppercase">{group.label}</p>
            )}
            <div className="space-y-1">
              {group.items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  title={collapsed ? item.label : undefined}
                  aria-label={item.label}
                  className={({ isActive }) =>
                    `group flex items-center gap-3 rounded-lg py-2 text-sm font-medium whitespace-nowrap transition ${collapsed ? 'justify-center px-0' : 'px-3'} ${
                      isActive ? 'bg-blue-50 text-blue-700' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      <MaterialIcon fill={isActive} className={`text-[20px] ${isActive ? 'text-blue-600' : 'text-slate-400 group-hover:text-slate-600'}`}>
                        {item.icon}
                      </MaterialIcon>
                      {collapsed ? null : item.label}
                    </>
                  )}
                </NavLink>
              ))}
            </div>
          </div>
        ))}
      </nav>

      <div className="border-t border-slate-200 p-3">
        <div className={`flex items-center gap-3 rounded-xl p-2 ${collapsed ? 'flex-col' : ''}`}>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blue-100 text-xs font-bold text-blue-700" title={user?.email}>
            {initials(user?.fullName || user?.email)}
          </span>
          <div className={`min-w-0 flex-1 ${collapsed ? 'hidden' : ''}`}>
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

/** Khung trang quản trị (chỉ dành cho màn hình máy tính): sidebar trái thu gọn/mở rộng được + thanh trên cùng */
export default function AdminLayout() {
  const { user, logout, hasPermission } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [quickSearch, setQuickSearch] = useState('');
  const searchTarget = quickSearchTarget(location.pathname);
  const [collapsed, setCollapsed] = useState(readCollapsed);

  // Ghi nhớ trạng thái thu gọn menu cho lần mở sau
  useEffect(() => {
    try {
      window.localStorage.setItem(SIDEBAR_STORAGE_KEY, collapsed ? '1' : '0');
    } catch {
      /* trình duyệt chặn localStorage -> bỏ qua */
    }
  }, [collapsed]);

  const handleLogout = async () => {
    await logout();
    navigate('/admin/login', { replace: true });
  };

  // Tìm nhanh ở thanh trên cùng -> mở trang Sách / Đơn hàng với từ khóa
  const handleQuickSearch = (event) => {
    event.preventDefault();
    const q = quickSearch.trim();
    navigate(q ? `${searchTarget.path}?q=${encodeURIComponent(q)}` : searchTarget.path);
    setQuickSearch('');
  };

  const crumbs = BREADCRUMBS[location.pathname] ?? ['Quản trị'];

  return (
    <div className="min-h-screen min-w-[1024px] bg-slate-50 text-slate-900">
      <aside className={`fixed inset-y-0 left-0 z-40 overflow-hidden border-r border-slate-200 bg-white transition-[width] duration-200 ${collapsed ? 'w-[72px]' : 'w-64'}`}>
        <Sidebar user={user} onLogout={handleLogout} collapsed={collapsed} canSee={hasPermission} />
      </aside>


      <div className={`transition-[padding] duration-200 ${collapsed ? 'pl-[72px]' : 'pl-64'}`}>
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-slate-200 bg-white/85 px-6 backdrop-blur">
          <button
            type="button"
            aria-label={collapsed ? 'Mở rộng menu' : 'Thu gọn menu'}
            aria-expanded={!collapsed}
            title={collapsed ? 'Mở rộng menu' : 'Thu gọn menu'}
            className="-ml-2 rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
            onClick={() => setCollapsed((c) => !c)}
          >
            <MaterialIcon>{collapsed ? 'menu' : 'menu_open'}</MaterialIcon>
          </button>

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
                aria-label={searchTarget.placeholder.replace('...', '')}
                placeholder={searchTarget.placeholder}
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

        <main className="mx-auto max-w-[1440px] px-6 py-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
