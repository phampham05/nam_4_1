import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext.jsx';
import MaterialIcon from '../../components/MaterialIcon.jsx';
import Button from '../../components/ui/Button.jsx';
import Card from '../../components/ui/Card.jsx';
import { inputClass, labelClass } from '../../components/ui/styles.js';
import { errorMessage } from '../../lib/errors.js';
import { formatCurrency } from '../../lib/format.js';
import { useCart } from './CartContext.jsx';
import { shopApi } from './shopApi.js';

/** Các cách thanh toán khách chọn được (MetaMask thêm ở gói 7D) */
export const CHECKOUT_METHODS = [
  { value: 'COD', icon: 'local_shipping', title: 'Thanh toán khi nhận hàng (COD)', text: 'Trả tiền mặt cho nhân viên giao hàng. Cửa hàng xác nhận đơn thủ công.' },
  { value: 'BANK_TRANSFER', icon: 'qr_code_2', title: 'Chuyển khoản ngân hàng (VietQR)', text: 'Quét mã QR bằng app ngân hàng, giữ nguyên nội dung chuyển khoản.' },
  { value: 'CRYPTO_ETH', icon: 'account_balance_wallet', title: 'Ví MetaMask (ETH)', text: 'Trả bằng ETH qua smart contract. Tiền được contract giữ tới khi đơn hoàn thành, hủy đơn được hoàn tự động.' },
];

/** Đặt hàng: địa chỉ giao + cách thanh toán. Tổng tiền do server tính lại từ giỏ (không tin số trên giao diện). */
export default function CheckoutPage() {
  const { user } = useAuth();
  const { cart, refresh } = useCart();
  const navigate = useNavigate();
  const [form, setForm] = useState({ phone: user?.phone ?? '', address: user?.address ?? '', paymentMethod: 'COD' });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (cart.items.length === 0 && !submitting) return <Navigate to="/cart" replace />;

  const update = (name) => (event) => setForm((current) => ({ ...current, [name]: event.target.value }));

  const submit = async (event) => {
    event.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const order = await shopApi.placeOrder({ phone: form.phone.trim(), address: form.address.trim(), paymentMethod: form.paymentMethod });
      await refresh();
      navigate(`/orders/${order.orderId}`, { replace: true, state: { justPlaced: true } });
    } catch (err) {
      setError(errorMessage(err));
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={submit} className="grid grid-cols-[1fr_340px] items-start gap-6">
      <div className="space-y-6">
        <Card className="space-y-4 p-6">
          <h1 className="text-lg font-bold text-slate-900">Thông tin giao hàng</h1>
          <div className="grid grid-cols-2 gap-4">
            <label>
              <span className={labelClass}>Người nhận</span>
              <input className={inputClass} value={user?.fullName || user?.email || ''} disabled />
            </label>
            <label>
              <span className={labelClass}>
                Số điện thoại <span className="text-red-500">*</span>
              </span>
              <input className={inputClass} required inputMode="tel" placeholder="0912345678" value={form.phone} onChange={update('phone')} />
            </label>
            <label className="col-span-2">
              <span className={labelClass}>
                Địa chỉ nhận hàng <span className="text-red-500">*</span>
              </span>
              <input className={inputClass} required maxLength={255} placeholder="Số nhà, đường, phường/xã, quận/huyện, tỉnh/thành" value={form.address} onChange={update('address')} />
            </label>
          </div>
        </Card>

        <Card className="space-y-3 p-6">
          <h2 className="text-lg font-bold text-slate-900">Phương thức thanh toán</h2>
          {CHECKOUT_METHODS.map((method) => (
            <label
              key={method.value}
              className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition ${form.paymentMethod === method.value ? 'border-blue-500 bg-blue-50/50 ring-2 ring-blue-500/20' : 'border-slate-200 hover:border-slate-300'}`}
            >
              <input type="radio" name="paymentMethod" value={method.value} checked={form.paymentMethod === method.value} onChange={update('paymentMethod')} className="mt-1" />
              <MaterialIcon className="text-[24px] text-blue-600">{method.icon}</MaterialIcon>
              <span>
                <span className="block font-semibold text-slate-900">{method.title}</span>
                <span className="block text-sm text-slate-500">{method.text}</span>
              </span>
            </label>
          ))}
        </Card>
      </div>

      <Card className="sticky top-24 space-y-4 p-5">
        <h2 className="font-bold text-slate-900">Đơn hàng ({cart.totalQuantity} cuốn)</h2>
        <ul className="max-h-64 space-y-2 overflow-y-auto text-sm">
          {cart.items.map((item) => (
            <li key={item.id} className="flex justify-between gap-3">
              <span className="min-w-0 truncate text-slate-700">
                {item.quantity} × {item.title}
              </span>
              <span className="shrink-0 text-slate-900">{formatCurrency(item.lineTotal)}</span>
            </li>
          ))}
        </ul>
        <div className="flex justify-between border-t border-slate-100 pt-3 text-lg font-bold">
          <span>Tổng cộng</span>
          <span className="text-blue-700">{formatCurrency(cart.totalPrice)}</span>
        </div>
        {error ? (
          <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </p>
        ) : null}
        <Button type="submit" variant="primary" icon="check_circle" className="w-full" disabled={submitting}>
          {submitting ? 'Đang đặt hàng...' : 'Xác nhận đặt hàng'}
        </Button>
        <Link to="/cart" className="block text-center text-sm text-slate-500 hover:text-blue-600">
          ← Quay lại giỏ hàng
        </Link>
      </Card>
    </form>
  );
}
