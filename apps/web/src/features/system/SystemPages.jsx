import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../auth/AuthContext.jsx';
import ConfirmDialog from '../../components/ConfirmDialog.jsx';
import Button from '../../components/ui/Button.jsx';
import Card from '../../components/ui/Card.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import { inputClass, labelClass } from '../../components/ui/styles.js';
import { api } from '../../lib/api.js';
import { errorMessage } from '../../lib/errors.js';

const NEW_USER = { fullName: '', email: '', password: '', role: 'USER' };
const roleOf = (u) => ['ADMIN', 'STAFF', 'USER'].find((r) => u.roles?.some((x) => x.name === r)) ?? '';

export function UsersPage() {
  const { user: me } = useAuth();
  const [users, setUsers] = useState([]);
  const [roles, setRoles] = useState([]);
  const [search, setSearch] = useState('');
  const [form, setForm] = useState(NEW_USER);
  const [editing, setEditing] = useState(null);
  const [removing, setRemoving] = useState(null);
  const [error, setError] = useState('');
  const fail = (e) => setError(errorMessage(e));

  const load = useCallback(() => api.get('/users').then(setUsers).catch(fail), []);
  useEffect(() => {
    load();
    api.get('/roles').then((list) => setRoles(list.map((r) => r.name))).catch(fail);
  }, [load]);

  const run = (action) => action.then(() => (setError(''), load())).catch(fail);
  const create = (e) => {
    e.preventDefault();
    const { role, ...body } = form;
    run(api.post('/users', { ...body, roles: [role] }).then(() => setForm(NEW_USER)));
  };
  const field = (name) => ({ className: inputClass, value: form[name], onChange: (e) => setForm({ ...form, [name]: e.target.value }) });
  const keyword = search.trim().toLowerCase();
  const shown = users.filter((u) => `${u.fullName ?? ''} ${u.email}`.toLowerCase().includes(keyword));
  const roleOptions = roles.map((r) => <option key={r} value={r}>{r}</option>);

  return (
    <>
      <PageHeader title="Người dùng" description={`${users.length} tài khoản`} />
      {error && <p role="alert" className="mb-3 text-sm text-red-600">{error}</p>}
      <Card className="mb-4 p-4">
        <form onSubmit={create} className="flex flex-wrap items-end gap-3">
          <label><span className={labelClass}>Họ tên</span><input {...field('fullName')} /></label>
          <label><span className={labelClass}>Email</span><input type="email" required {...field('email')} /></label>
          <label><span className={labelClass}>Mật khẩu</span><input type="password" minLength={6} maxLength={72} required autoComplete="new-password" {...field('password')} /></label>
          <label><span className={labelClass}>Quyền</span><select {...field('role')}>{roleOptions}</select></label>
          <Button variant="primary" type="submit">Thêm tài khoản</Button>
        </form>
      </Card>
      <input aria-label="Tìm người dùng" className={`${inputClass} mb-3 max-w-sm`} placeholder="Tìm theo tên hoặc email" value={search} onChange={(e) => setSearch(e.target.value)} />
      <Card className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 text-slate-500">
            <tr>{['Họ tên', 'Email', 'Quyền', 'Trạng thái', 'Thao tác'].map((h) => <th key={h} className="p-3 font-semibold">{h}</th>)}</tr>
          </thead>
          <tbody>
            {shown.map((u) => {
              const self = u.id === me?.id;
              const disabled = u.status === 'DISABLED';
              return (
                <tr key={u.id} className="border-b border-slate-100">
                  <td className="p-3">{u.fullName}</td>
                  <td className="p-3">{u.email}</td>
                  <td className="p-3">
                    <select aria-label={`Quyền của ${u.email}`} className={inputClass} disabled={self} value={roleOf(u)} onChange={(e) => run(api.put(`/users/${u.id}`, { roles: [e.target.value] }))}>{roleOptions}</select>
                  </td>
                  <td className={`p-3 ${disabled ? 'text-red-600' : 'text-emerald-700'}`}>{disabled ? 'Đã khóa' : 'Hoạt động'}</td>
                  <td className="p-3 whitespace-nowrap">
                    <Button size="sm" onClick={() => setEditing(u)}>Sửa</Button>{' '}
                    <Button size="sm" disabled={self} onClick={() => run(api.patch(`/users/${u.id}/status`, { status: disabled ? 'ACTIVE' : 'DISABLED' }))}>{disabled ? 'Mở khóa' : 'Khóa'}</Button>{' '}
                    <Button size="sm" variant="danger-ghost" disabled={self} onClick={() => setRemoving(u)}>Xóa</Button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>
      {editing && <EditUser user={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />}
      {removing && <ConfirmDialog danger title="Xóa tài khoản" message={`Xóa ${removing.email}? Không thể hoàn tác.`} confirmLabel="Xóa" onCancel={() => setRemoving(null)} onConfirm={() => { run(api.delete(`/users/${removing.id}`)); setRemoving(null); }} />}
    </>
  );
}

const EDIT_FIELDS = [['fullName', 'Họ tên', 255], ['phone', 'Số điện thoại', 20], ['address', 'Địa chỉ', 255]];

function EditUser({ user, onClose, onSaved }) {
  const [form, setForm] = useState({ fullName: user.fullName ?? '', phone: user.phone ?? '', address: user.address ?? '', password: '' });
  const [error, setError] = useState('');
  const bind = (name) => ({ className: inputClass, value: form[name], onChange: (e) => setForm({ ...form, [name]: e.target.value }) });
  const save = (e) => {
    e.preventDefault();
    const { password, ...info } = form;
    api.put(`/users/${user.id}`, password ? { ...info, password } : info).then(onSaved).catch((err) => setError(errorMessage(err)));
  };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
      <form role="dialog" aria-label="Sửa tài khoản" onSubmit={save} className="w-full max-w-md space-y-3 rounded-2xl bg-white p-6 shadow-2xl">
        <h2 className="font-bold">Sửa tài khoản {user.email}</h2>
        {EDIT_FIELDS.map(([name, label, max]) => <label key={name} className="block"><span className={labelClass}>{label}</span><input maxLength={max} {...bind(name)} /></label>)}
        <label className="block"><span className={labelClass}>Mật khẩu mới (bỏ trống nếu không đổi)</span><input type="password" minLength={6} maxLength={72} autoComplete="new-password" {...bind('password')} /></label>
        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        <div className="flex justify-end gap-2"><Button onClick={onClose}>Hủy</Button><Button variant="primary" type="submit">Lưu thay đổi</Button></div>
      </form>
    </div>
  );
}

const TEXTS = [['storeName', 'Tên cửa hàng', 100], ['officeAddress', 'Địa chỉ', 255], ['supportPhone', 'Hotline', 20]];
const FLAGS = [['stockAlert', 'Cảnh báo sắp hết hàng trên trang Tổng quan'], ['newReview', 'Hiện số đánh giá mới trên trang Tổng quan']];

export function SettingsPage() {
  const [form, setForm] = useState(null);
  const [message, setMessage] = useState('');
  useEffect(() => {
    api.get('/settings').then(setForm).catch((e) => setMessage(errorMessage(e)));
  }, []);
  const save = (e) => {
    e.preventDefault();
    api.put('/settings', form).then((saved) => (setForm(saved), setMessage('Đã lưu cài đặt.'))).catch((err) => setMessage(errorMessage(err)));
  };
  return (
    <>
      <PageHeader title="Cài đặt" description="Thông tin cửa hàng và cảnh báo" />
      {message && <p role="status" className="mb-3 text-sm">{message}</p>}
      {form && (
        <Card className="max-w-xl p-5">
          <form onSubmit={save} className="space-y-4">
            {TEXTS.map(([name, label, max]) => <label key={name} className="block"><span className={labelClass}>{label}</span><input className={inputClass} maxLength={max} required={name === 'storeName'} value={form[name] ?? ''} onChange={(e) => setForm({ ...form, [name]: e.target.value })} /></label>)}
            {FLAGS.map(([name, label]) => <label key={name} className="flex gap-2 text-sm"><input type="checkbox" checked={Boolean(form[name])} onChange={(e) => setForm({ ...form, [name]: e.target.checked })} />{label}</label>)}
            <Button variant="primary" type="submit">Lưu cài đặt</Button>
          </form>
        </Card>
      )}
    </>
  );
}
