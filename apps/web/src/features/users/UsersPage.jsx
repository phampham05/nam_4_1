import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../../auth/AuthContext.jsx';
import ConfirmDialog from '../../components/ConfirmDialog.jsx';
import MaterialIcon from '../../components/MaterialIcon.jsx';
import Pagination from '../../components/Pagination.jsx';
import { useToast } from '../../components/Toast.jsx';
import Badge from '../../components/ui/Badge.jsx';
import Button, { IconButton } from '../../components/ui/Button.jsx';
import Card from '../../components/ui/Card.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import StatCard from '../../components/ui/StatCard.jsx';
import { selectClass } from '../../components/ui/styles.js';
import { errorMessage } from '../../lib/errors.js';
import { initials } from '../../lib/format.js';
import UserFormModal from './UserFormModal.jsx';
import { roleNamesOf, ROLE_META, STATUS_META } from './userMeta.js';
import { usersApi } from './usersApi.js';

/**
 * Quản lý tài khoản (quyền USER_MANAGE, chỉ ADMIN).
 * Số tài khoản ít nên tải 1 lần rồi tìm / lọc / phân trang ngay trên trình duyệt.
 */
export default function UsersPage() {
  const toast = useToast();
  const { user: me } = useAuth();
  const [users, setUsers] = useState([]);
  const [roles, setRoles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const refreshingRef = useRef(false);

  const [search, setSearch] = useState('');
  const [role, setRole] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(10);

  const [dialog, setDialog] = useState(null); // { type: 'create' | 'edit' | 'lock' | 'delete', user }
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    usersApi
      .list()
      .then((list) => {
        if (cancelled) return;
        setUsers(list);
        setError('');
        if (refreshingRef.current) toast.success(`Đã cập nhật danh sách (${list.length} tài khoản)`);
      })
      .catch((err) => !cancelled && setError(errorMessage(err)))
      .finally(() => {
        refreshingRef.current = false;
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey, toast]);

  useEffect(() => {
    usersApi.roles().then((list) => setRoles(list.map((r) => r.name))).catch(() => setRoles([]));
  }, []);

  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  const stats = useMemo(() => {
    const count = (fn) => users.filter(fn).length;
    return {
      total: users.length,
      staff: count((u) => roleNamesOf(u).some((r) => r === 'ADMIN' || r === 'STAFF')),
      customers: count((u) => !roleNamesOf(u).some((r) => r === 'ADMIN' || r === 'STAFF')),
      disabled: count((u) => u.status === 'DISABLED'),
    };
  }, [users]);

  const filtered = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    return users.filter(
      (u) =>
        (!keyword || `${u.fullName ?? ''} ${u.email} ${u.phone ?? ''}`.toLowerCase().includes(keyword)) &&
        (!role || roleNamesOf(u).includes(role)) &&
        (!status || u.status === status),
    );
  }, [users, search, role, status]);

  const totalPages = Math.ceil(filtered.length / size);
  const currentPage = Math.min(page, Math.max(totalPages - 1, 0));
  const shown = filtered.slice(currentPage * size, (currentPage + 1) * size);
  const hasFilters = Boolean(search.trim() || role || status);

  const resetPage = (setter) => (event) => {
    setter(event.target.value);
    setPage(0);
  };

  const clearFilters = () => {
    setSearch('');
    setRole('');
    setStatus('');
    setPage(0);
  };

  const quickFilter = (next) => {
    clearFilters();
    if (next.status) setStatus(next.status);
    if (next.role) setRole(next.role);
  };

  const run = async (action, message) => {
    setBusy(true);
    try {
      await action();
      toast.success(message);
      setDialog(null);
      reload();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  // Mở khóa làm ngay; khóa thì hỏi lại (tài khoản bị đăng xuất ngay lập tức)
  const toggleStatus = (user) => {
    if (user.status === 'DISABLED') run(() => usersApi.setStatus(user.id, 'ACTIVE'), `Đã mở khóa ${user.email}`);
    else setDialog({ type: 'lock', user });
  };

  return (
    <>
      <PageHeader
        title="Người dùng"
        description="Tạo tài khoản, phân vai trò, khóa hoặc xóa tài khoản."
        actions={
          <>
            <Button
              icon="refresh"
              iconClassName={loading ? 'animate-spin' : ''}
              disabled={loading}
              onClick={() => {
                refreshingRef.current = true;
                reload();
              }}
            >
              Làm mới
            </Button>
            <Button variant="primary" icon="person_add" onClick={() => setDialog({ type: 'create' })}>
              Thêm tài khoản
            </Button>
          </>
        }
      />

      <div className="mb-6 grid grid-cols-4 gap-4">
        <StatCard icon="group" tone="blue" label="Tổng tài khoản" loading={loading && !users.length} value={stats.total} hint="Mọi vai trò" />
        <StatCard icon="admin_panel_settings" tone="amber" label="Quản trị & nhân viên" loading={loading && !users.length} value={stats.staff} hint="Vào được trang quản trị" />
        <StatCard icon="person" tone="green" label="Khách hàng" loading={loading && !users.length} value={stats.customers} hint="Bấm để lọc" onClick={() => quickFilter({ role: 'USER' })} title="Lọc khách hàng" />
        <StatCard icon="lock" tone="red" label="Đã khóa" loading={loading && !users.length} value={stats.disabled} hint="Bấm để lọc" onClick={() => quickFilter({ status: 'DISABLED' })} title="Lọc tài khoản đã khóa" />
      </div>

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 p-4">
          <label className="flex min-w-[260px] flex-1 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 transition focus-within:border-blue-500 focus-within:bg-white focus-within:ring-4 focus-within:ring-blue-500/10">
            <MaterialIcon className="text-[20px] text-slate-400">search</MaterialIcon>
            <input
              type="search"
              aria-label="Tìm người dùng"
              placeholder="Tên, email hoặc số điện thoại..."
              className="w-full bg-transparent text-sm outline-none placeholder:text-slate-400"
              value={search}
              onChange={resetPage(setSearch)}
            />
          </label>
          <div className="flex shrink-0 items-center gap-2">
            <select aria-label="Lọc theo vai trò" className={`${selectClass} w-40`} value={role} onChange={resetPage(setRole)}>
              <option value="">Mọi vai trò</option>
              {Object.entries(ROLE_META).map(([key, meta]) => (
                <option key={key} value={key}>
                  {meta.label}
                </option>
              ))}
            </select>
            <select aria-label="Lọc theo trạng thái" className={`${selectClass} w-40`} value={status} onChange={resetPage(setStatus)}>
              <option value="">Mọi trạng thái</option>
              {Object.entries(STATUS_META).map(([key, meta]) => (
                <option key={key} value={key}>
                  {meta.label}
                </option>
              ))}
            </select>
            {hasFilters ? (
              <Button variant="ghost" icon="filter_alt_off" onClick={clearFilters}>
                Xóa bộ lọc
              </Button>
            ) : null}
          </div>
        </div>

        {error ? (
          <p role="alert" className="m-4 flex items-center gap-2 rounded-lg bg-red-50 px-3.5 py-2.5 text-sm text-red-700 ring-1 ring-red-100">
            <MaterialIcon className="text-[18px]">error</MaterialIcon>
            {error}
          </p>
        ) : null}

        <div className="thin-scroll overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead className="bg-slate-50/80">
              <tr className="border-b border-slate-100 text-xs font-semibold whitespace-nowrap text-slate-500">
                <th className="px-3 py-3">Tài khoản</th>
                <th className="px-3 py-3">Số điện thoại</th>
                <th className="px-3 py-3">Vai trò</th>
                <th className="px-3 py-3">Trạng thái</th>
                <th className="sticky right-0 bg-slate-50 px-3 py-3 text-right shadow-[inset_1px_0_0_0_#f1f5f9]">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {!loading && shown.length === 0 ? (
                <tr>
                  <td colSpan={5}>
                    <EmptyState icon="person_search" title="Không có tài khoản phù hợp" description={hasFilters ? 'Thử đổi từ khóa hoặc xóa bộ lọc.' : 'Chưa có tài khoản nào.'} />
                  </td>
                </tr>
              ) : null}
              {shown.map((u) => {
                const self = u.id === me?.id;
                const st = STATUS_META[u.status] ?? STATUS_META.ACTIVE;
                return (
                  <tr key={u.id} className="bg-white hover:bg-slate-50">
                    <td className="px-3 py-3">
                      <div className="flex items-center gap-3">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blue-100 text-xs font-bold text-blue-700">
                          {initials(u.fullName || u.email)}
                        </span>
                        <div className="min-w-0">
                          <p className="flex items-center gap-2 font-semibold text-slate-900">
                            <span className="max-w-[240px] truncate">{u.fullName || 'Chưa đặt tên'}</span>
                            {self ? <Badge tone="blue">Bạn</Badge> : null}
                          </p>
                          <p className="max-w-[280px] truncate text-xs text-slate-500">{u.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap text-slate-600">{u.phone || '—'}</td>
                    <td className="px-3 py-3">
                      <div className="flex flex-wrap gap-1">
                        {roleNamesOf(u).length === 0 ? <span className="text-xs text-slate-400">Chưa có</span> : null}
                        {roleNamesOf(u).map((name) => (
                          <Badge key={name} tone={ROLE_META[name]?.tone ?? 'slate'}>
                            {ROLE_META[name]?.label ?? name}
                          </Badge>
                        ))}
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <Badge tone={st.tone} dot>
                        {st.label}
                      </Badge>
                    </td>
                    <td className="sticky right-0 bg-inherit px-3 py-3 shadow-[inset_1px_0_0_0_#f1f5f9]">
                      <div className="flex justify-end gap-0.5">
                        <IconButton icon="edit" tone="blue" label={`Sửa ${u.email}`} onClick={() => setDialog({ type: 'edit', user: u })} />
                        <IconButton
                          icon={u.status === 'DISABLED' ? 'lock_open' : 'lock'}
                          label={`${u.status === 'DISABLED' ? 'Mở khóa' : 'Khóa'} ${u.email}`}
                          disabled={self || busy}
                          title={self ? 'Không tự khóa chính mình' : undefined}
                          onClick={() => toggleStatus(u)}
                        />
                        <IconButton icon="delete" tone="red" label={`Xóa ${u.email}`} disabled={self} title={self ? 'Không tự xóa chính mình' : undefined} onClick={() => setDialog({ type: 'delete', user: u })} />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <Pagination
          unit="tài khoản"
          page={currentPage}
          size={size}
          totalElements={filtered.length}
          totalPages={totalPages}
          onPageChange={setPage}
          onSizeChange={(s) => {
            setSize(s);
            setPage(0);
          }}
        />
      </Card>

      {dialog?.type === 'create' || dialog?.type === 'edit' ? (
        <UserFormModal
          user={dialog.user}
          isSelf={dialog.user?.id === me?.id}
          roles={roles}
          onClose={() => setDialog(null)}
          onSaved={(saved, isEdit) => {
            toast.success(isEdit ? `Đã cập nhật ${saved.email}` : `Đã tạo tài khoản ${saved.email}`);
            setDialog(null);
            reload();
          }}
        />
      ) : null}
      {dialog?.type === 'lock' ? (
        <ConfirmDialog
          danger
          busy={busy}
          title="Khóa tài khoản"
          confirmLabel="Khóa tài khoản"
          message={`Khóa ${dialog.user.email}? Tài khoản bị đăng xuất ngay và không đăng nhập được cho đến khi mở khóa.`}
          onConfirm={() => run(() => usersApi.setStatus(dialog.user.id, 'DISABLED'), `Đã khóa ${dialog.user.email}`)}
          onCancel={() => setDialog(null)}
        />
      ) : null}
      {dialog?.type === 'delete' ? (
        <ConfirmDialog
          danger
          busy={busy}
          title="Xóa tài khoản"
          confirmLabel="Xóa vĩnh viễn"
          message={`Xóa ${dialog.user.email}? Không thể hoàn tác. Tài khoản đã có đơn hàng hoặc đánh giá sẽ không xóa được, hãy khóa thay vì xóa.`}
          onConfirm={() => run(() => usersApi.remove(dialog.user.id), `Đã xóa ${dialog.user.email}`)}
          onCancel={() => setDialog(null)}
        />
      ) : null}
    </>
  );
}
