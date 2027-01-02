import { useState } from 'react';
import { useAuth } from '../../auth/AuthContext.jsx';
import { useToast } from '../../components/Toast.jsx';
import Button from '../../components/ui/Button.jsx';
import Card from '../../components/ui/Card.jsx';
import { inputClass, labelClass } from '../../components/ui/styles.js';
import { errorMessage } from '../../lib/errors.js';
import TwoFactorCard from '../mfa/TwoFactorCard.jsx';
import { shopApi } from './shopApi.js';

const blankToNull = (value) => (value.trim() === '' ? null : value.trim());

/** Hồ sơ cá nhân (tên, SĐT, địa chỉ mặc định khi đặt hàng) + đổi mật khẩu + xác thực 2 lớp (6B) */
export default function AccountPage() {
  const { user, reloadUser } = useAuth();
  const toast = useToast();
  const [profile, setProfile] = useState({ fullName: user?.fullName ?? '', phone: user?.phone ?? '', address: user?.address ?? '', bio: user?.bio ?? '' });
  const [passwords, setPasswords] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [saving, setSaving] = useState('');
  const [error, setError] = useState('');

  const saveProfile = async (event) => {
    event.preventDefault();
    setSaving('profile');
    try {
      await shopApi.updateMe({
        fullName: blankToNull(profile.fullName),
        phone: blankToNull(profile.phone),
        address: blankToNull(profile.address),
        bio: blankToNull(profile.bio),
      });
      await reloadUser?.();
      toast.success('Đã lưu thông tin tài khoản');
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving('');
    }
  };

  const changePassword = async (event) => {
    event.preventDefault();
    setError('');
    if (passwords.newPassword !== passwords.confirm) {
      setError('Mật khẩu nhập lại không khớp');
      return;
    }
    setSaving('password');
    try {
      await shopApi.changePassword({ currentPassword: passwords.currentPassword, newPassword: passwords.newPassword });
      setPasswords({ currentPassword: '', newPassword: '', confirm: '' });
      toast.success('Đã đổi mật khẩu. Các thiết bị khác đã bị đăng xuất.');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving('');
    }
  };

  const field = (state, setState) => (name) => ({ value: state[name], onChange: (e) => setState((s) => ({ ...s, [name]: e.target.value })) });
  const p = field(profile, setProfile);
  const pw = field(passwords, setPasswords);

  return (
    <div className="grid grid-cols-2 items-start gap-6">
      <Card className="p-6">
        <form onSubmit={saveProfile} className="space-y-4">
          <div>
            <h1 className="text-lg font-bold text-slate-900">Tài khoản của tôi</h1>
            <p className="text-sm text-slate-500">{user?.email}</p>
          </div>
          <label className="block">
            <span className={labelClass}>Họ tên</span>
            <input className={inputClass} maxLength={255} {...p('fullName')} />
          </label>
          <label className="block">
            <span className={labelClass}>Số điện thoại</span>
            <input className={inputClass} maxLength={20} inputMode="tel" {...p('phone')} />
          </label>
          <label className="block">
            <span className={labelClass}>Địa chỉ giao hàng mặc định</span>
            <input className={inputClass} maxLength={255} {...p('address')} />
          </label>
          <label className="block">
            <span className={labelClass}>Giới thiệu</span>
            <textarea className={`${inputClass} min-h-20`} maxLength={255} {...p('bio')} />
          </label>
          <Button type="submit" variant="primary" icon="save" disabled={saving === 'profile'}>
            Lưu thông tin
          </Button>
        </form>
      </Card>

      <Card className="p-6">
        <form onSubmit={changePassword} className="space-y-4">
          <h2 className="text-lg font-bold text-slate-900">Đổi mật khẩu</h2>
          <label className="block">
            <span className={labelClass}>Mật khẩu hiện tại</span>
            <input className={inputClass} type="password" required autoComplete="current-password" {...pw('currentPassword')} />
          </label>
          <label className="block">
            <span className={labelClass}>Mật khẩu mới</span>
            <input className={inputClass} type="password" required minLength={8} maxLength={72} autoComplete="new-password" {...pw('newPassword')} />
            <span className="mt-1 block text-xs text-slate-500">Tối thiểu 8 ký tự, gồm cả chữ và số.</span>
          </label>
          <label className="block">
            <span className={labelClass}>Nhập lại mật khẩu mới</span>
            <input className={inputClass} type="password" required autoComplete="new-password" {...pw('confirm')} />
          </label>
          {error ? (
            <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </p>
          ) : null}
          <Button type="submit" variant="primary" icon="key" disabled={saving === 'password'}>
            Đổi mật khẩu
          </Button>
        </form>
      </Card>

      <TwoFactorCard />
    </div>
  );
}
