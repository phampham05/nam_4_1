import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import MaterialIcon from '../components/MaterialIcon.jsx';

const NAV_ITEMS = [
  { to: '/admin/books', end: true, icon: 'menu_book', label: 'Sách' },
  { to: '/admin/books/trash', end: false, icon: 'delete', label: 'Thùng rác' },
];

/** Khung trang quản trị: sidebar bên trái giống bookstore-admin cũ */
export default function AdminLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="min-h-screen bg-white text-slate-900">
      <aside className="fixed inset-y-0 left-0 z-40 flex h-screen w-64 flex-col border-r border-slate-200 bg-slate-50">
        <div className="mb-6 px-8 py-6">
          <h1 className="text-xl font-bold tracking-tighter text-slate-900">BookStore</h1>
          <p className="text-[10px] font-semibold tracking-widest text-slate-500 uppercase">Quản trị hệ thống</p>
        </div>

        <nav className="flex flex-1 flex-col gap-1 px-4">
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-lg px-4 py-2 transition-colors ${
                  isActive ? 'bg-blue-50/50 font-semibold text-blue-600' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <MaterialIcon fill={isActive}>{item.icon}</MaterialIcon>
                  <span>{item.label}</span>
                </>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="border-t border-slate-200 p-4">
          <p className="truncate px-4 pb-2 text-xs text-slate-500" title={user?.email}>
            {user?.fullName || user?.email}
          </p>
          <button type="button" className="flex w-full items-center gap-3 rounded-lg px-4 py-2 text-slate-600 hover:bg-slate-100 hover:text-slate-900" onClick={handleLogout}>
            <MaterialIcon>logout</MaterialIcon>
            <span>Đăng xuất</span>
          </button>
        </div>
      </aside>

      <main className="ml-64 min-h-screen px-8 pt-8 pb-12">
        <Outlet />
      </main>
    </div>
  );
}
