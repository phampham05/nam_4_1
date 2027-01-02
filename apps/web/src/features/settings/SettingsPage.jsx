import { useEffect, useState } from 'react';
import MaterialIcon from '../../components/MaterialIcon.jsx';
import { useToast } from '../../components/Toast.jsx';
import Button from '../../components/ui/Button.jsx';
import Card from '../../components/ui/Card.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import { inputClass, labelClass } from '../../components/ui/styles.js';
import { api } from '../../lib/api.js';
import { errorMessage } from '../../lib/errors.js';
import { formatCurrency } from '../../lib/format.js';

const TEXT_FIELDS = [
  ['storeName', 'Tên cửa hàng', 100, 'PP Bookstore', true],
  ['officeAddress', 'Địa chỉ', 255, 'Số nhà, đường, quận, thành phố', false],
  ['supportPhone', 'Hotline', 20, '0912345678', false],
];

const FLAGS = [
  ['stockAlert', 'Cảnh báo sắp hết hàng', 'Hiện danh sách sách còn dưới 10 cuốn trên trang Tổng quan.'],
  ['newReview', 'Thông báo đánh giá mới', 'Hiện số đánh giá mới trong 7 ngày ở mục "Việc cần làm".'],
];

/** Công tắc bật/tắt (checkbox có role="switch" để trình đọc màn hình hiểu đúng) */
function Toggle({ checked, onChange, label, description, disabled }) {
  return (
    <label className={`flex items-start justify-between gap-4 py-3 ${disabled ? 'opacity-60' : 'cursor-pointer'}`}>
      <span>
        <span className="block text-sm font-semibold text-slate-900">{label}</span>
        <span className="block text-xs text-slate-500">{description}</span>
      </span>
      <input type="checkbox" role="switch" className="peer sr-only" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span aria-hidden="true" className="relative mt-0.5 h-6 w-11 shrink-0 rounded-full bg-slate-200 transition peer-checked:bg-blue-600 peer-focus-visible:ring-4 peer-focus-visible:ring-blue-500/20 after:absolute after:top-0.5 after:left-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:shadow after:transition peer-checked:after:translate-x-5" />
    </label>
  );
}

/** Cài đặt cửa hàng: chỉ ADMIN (quyền SETTINGS_MANAGE) */
export default function SettingsPage() {
  const toast = useToast();
  const [saved, setSaved] = useState(null);
  const [form, setForm] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api
      .get('/settings')
      .then((result) => {
        setSaved(result);
        setForm(result);
      })
      .catch((err) => setError(errorMessage(err)));
  }, []);

  const dirty = form && saved && JSON.stringify(form) !== JSON.stringify(saved);
  const set = (name, value) => setForm((current) => ({ ...current, [name]: value }));

  const submit = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const result = await api.put('/settings', form);
      setSaved(result);
      setForm(result);
      toast.success('Đã lưu cài đặt');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageHeader title="Cài đặt" description="Thông tin cửa hàng in trên hóa đơn, trang Liên hệ và các cảnh báo trên trang Tổng quan." />
      {error ? (
        <p role="alert" className="mb-4 flex items-center gap-2 rounded-lg bg-red-50 px-3.5 py-2.5 text-sm text-red-700 ring-1 ring-red-100">
          <MaterialIcon className="text-[18px]">error</MaterialIcon>
          {error}
        </p>
      ) : null}
      {!form ? (
        <div className="h-64 max-w-3xl animate-pulse rounded-2xl bg-white" />
      ) : (
        <form onSubmit={submit} className="max-w-3xl space-y-6">
          <Card className="p-6">
            <h2 className="mb-1 text-sm font-semibold text-slate-900">Thông tin cửa hàng</h2>
            <p className="mb-4 text-xs text-slate-500">
              Đổi thông tin ở đây thì hóa đơn PDF tạo sau đó cũng đổi theo.
            </p>
            <div className="grid grid-cols-2 gap-4">
              {TEXT_FIELDS.map(([name, label, max, placeholder, required]) => (
                <label key={name} className={name === 'officeAddress' ? 'col-span-2' : ''}>
                  <span className={labelClass}>
                    {label}
                    {required ? <span className="text-red-500"> *</span> : null}
                  </span>
                  <input className={inputClass} maxLength={max} required={required} placeholder={placeholder} value={form[name] ?? ''} onChange={(e) => set(name, e.target.value)} />
                </label>
              ))}
            </div>
          </Card>

          {/* 7D: tỉ giá demo cho thanh toán ETH qua MetaMask */}
          <Card className="p-6">
            <h2 className="mb-1 text-sm font-semibold text-slate-900">Thanh toán ETH (MetaMask)</h2>
            <p className="mb-4 text-xs text-slate-500">
              Tỉ giá DEMO dùng để báo giá đơn trả bằng ETH trên chain Anvil cục bộ, không phải tỉ giá thị trường. Đổi tỉ giá chỉ áp dụng cho báo giá mới.
            </p>
            <label className="block max-w-sm">
              <span className={labelClass}>1 ETH = ? VND</span>
              <input
                type="number"
                className={inputClass}
                min={1000}
                max={1_000_000_000_000}
                step={1}
                required
                value={form.ethVndRate ?? ''}
                onChange={(e) => set('ethVndRate', e.target.value === '' ? '' : Number(e.target.value))}
              />
              {Number(form.ethVndRate) > 0 ? (
                <span className="mt-1 block text-xs text-slate-500">
                  Đơn 100.000 đ ≈ {(100_000 / Number(form.ethVndRate)).toPrecision(3)} ETH · 1 ETH = {formatCurrency(Number(form.ethVndRate))}
                </span>
              ) : null}
            </label>
          </Card>

          <Card className="divide-y divide-slate-100 px-6 py-2">
            {FLAGS.map(([name, label, description]) => (
              <Toggle key={name} label={label} description={description} checked={Boolean(form[name])} onChange={(value) => set(name, value)} />
            ))}
            <Toggle
              label="Gửi email báo cáo định kỳ"
              description="Giữ từ bản Java, chưa dùng vì hệ thống không gửi email thật."
              checked={Boolean(form.periodicEmail)}
              onChange={(value) => set('periodicEmail', value)}
              disabled
            />
          </Card>

          <div className="flex items-center gap-3">
            <Button type="submit" variant="primary" icon="save" disabled={saving || !dirty}>
              {saving ? 'Đang lưu...' : 'Lưu cài đặt'}
            </Button>
            {dirty ? (
              <Button variant="ghost" onClick={() => setForm(saved)}>
                Hoàn tác
              </Button>
            ) : (
              <span className="text-xs text-slate-500">Chưa có thay đổi</span>
            )}
          </div>
        </form>
      )}
    </>
  );
}
