import { useState } from 'react';
import MaterialIcon from '../../components/MaterialIcon.jsx';
import Modal from '../../components/Modal.jsx';
import Button from '../../components/ui/Button.jsx';
import { inputClass, labelClass, selectClass } from '../../components/ui/styles.js';
import { errorMessage } from '../../lib/errors.js';
import { primaryRole, ROLE_META } from './userMeta.js';
import { usersApi } from './usersApi.js';

const blankToNull = (value) => (value.trim() === '' ? null : value.trim());

/**
 * Thêm / sửa tài khoản.
 * - Thêm: email + mật khẩu bắt buộc.
 * - Sửa: email không đổi được; mật khẩu mới bỏ trống = giữ nguyên (đổi thì các phiên cũ bị đăng xuất).
 * - Tự sửa chính mình: không đổi được vai trò (tránh tự gỡ quyền ADMIN, backend cũng chặn).
 */
export default function UserFormModal({ user, isSelf, roles, onClose, onSaved }) {
  const isEdit = Boolean(user);
  const [form, setForm] = useState({
    email: user?.email ?? '',
    fullName: user?.fullName ?? '',
    phone: user?.phone ?? '',
    address: user?.address ?? '',
    password: '',
    role: user ? primaryRole(user) : 'USER',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const update = (name) => (event) => setForm((current) => ({ ...current, [name]: event.target.value }));
  const roleOptions = roles.length ? roles : Object.keys(ROLE_META);

  const submit = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const saved = isEdit
        ? await usersApi.update(user.id, {
            fullName: blankToNull(form.fullName),
            phone: blankToNull(form.phone),
            address: blankToNull(form.address),
            ...(form.password ? { password: form.password } : {}),
            // Chỉ gửi vai trò khi thật sự đổi (giữ nguyên tài khoản đang có nhiều vai trò)
            ...(!isSelf && form.role !== primaryRole(user) ? { roles: [form.role] } : {}),
          })
        : await usersApi.create({ email: form.email.trim(), password: form.password, fullName: blankToNull(form.fullName), roles: [form.role] });
      onSaved(saved, isEdit);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      size="md"
      icon={isEdit ? 'manage_accounts' : 'person_add'}
      title={isEdit ? 'Sửa tài khoản' : 'Thêm tài khoản'}
      description={isEdit ? user.email : 'Tài khoản mới đăng nhập được ngay bằng email và mật khẩu này.'}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Hủy
          </Button>
          <Button type="submit" form="user-form" variant="primary" icon="save" disabled={saving}>
            {saving ? 'Đang lưu...' : isEdit ? 'Lưu thay đổi' : 'Tạo tài khoản'}
          </Button>
        </>
      }
    >
      <form id="user-form" onSubmit={submit} className="grid grid-cols-2 gap-4">
        {!isEdit ? (
          <label className="col-span-2">
            <span className={labelClass}>
              Email <span className="text-red-500">*</span>
            </span>
            <input className={inputClass} type="email" required maxLength={255} autoComplete="off" value={form.email} onChange={update('email')} />
          </label>
        ) : null}
        <label>
          <span className={labelClass}>Họ tên</span>
          <input className={inputClass} maxLength={255} value={form.fullName} onChange={update('fullName')} />
        </label>
        <label>
          <span className={labelClass}>Vai trò</span>
          <select className={`${selectClass} w-full`} value={form.role} disabled={isSelf} onChange={update('role')}>
            {roleOptions.map((name) => (
              <option key={name} value={name}>
                {ROLE_META[name]?.label ?? name}
              </option>
            ))}
          </select>
          {isSelf ? <span className="mt-1 block text-xs text-slate-500">Không tự đổi vai trò của chính mình.</span> : null}
        </label>
        {isEdit ? (
          <>
            <label>
              <span className={labelClass}>Số điện thoại</span>
              <input className={inputClass} maxLength={20} value={form.phone} onChange={update('phone')} />
            </label>
            <label>
              <span className={labelClass}>Địa chỉ</span>
              <input className={inputClass} maxLength={255} value={form.address} onChange={update('address')} />
            </label>
          </>
        ) : null}
        <label className="col-span-2">
          <span className={labelClass}>
            {isEdit ? 'Mật khẩu mới (bỏ trống nếu không đổi)' : 'Mật khẩu'}
            {!isEdit ? <span className="text-red-500"> *</span> : null}
          </span>
          <input
            className={inputClass}
            type="password"
            minLength={8}
            maxLength={72}
            required={!isEdit}
            autoComplete="new-password"
            value={form.password}
            onChange={update('password')}
          />
          <span className="mt-1 block text-xs text-slate-500">Tối thiểu 8 ký tự, gồm cả chữ và số.</span>
          {isEdit && form.password ? <span className="mt-1 block text-xs text-amber-600">Đổi mật khẩu sẽ đăng xuất tài khoản này khỏi mọi thiết bị.</span> : null}
        </label>
        {error ? (
          <p role="alert" className="col-span-2 flex items-center gap-2 rounded-lg bg-red-50 px-3.5 py-2.5 text-sm text-red-700 ring-1 ring-red-100">
            <MaterialIcon className="text-[18px]">error</MaterialIcon>
            {error}
          </p>
        ) : null}
      </form>
    </Modal>
  );
}
