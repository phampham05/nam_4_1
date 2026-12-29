import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import ConfirmDialog from '../../components/ConfirmDialog.jsx';
import { useToast } from '../../components/Toast.jsx';
import Button, { IconButton } from '../../components/ui/Button.jsx';
import Card from '../../components/ui/Card.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import { errorMessage } from '../../lib/errors.js';
import { formatCurrency } from '../../lib/format.js';
import BookCover from './BookCover.jsx';
import { useCart } from './CartContext.jsx';
import { shopApi } from './shopApi.js';

/** Giỏ hàng: đổi số lượng (không vượt tồn kho), xóa, tổng tiền -> đặt hàng */
export default function CartPage() {
  const { cart, setCart, refresh } = useCart();
  const toast = useToast();
  const navigate = useNavigate();
  const [busyId, setBusyId] = useState(null);
  const [clearing, setClearing] = useState(false);

  const run = async (id, action) => {
    setBusyId(id);
    try {
      const next = await action();
      if (next?.items) setCart(next);
      else await refresh();
    } catch (err) {
      toast.error(errorMessage(err));
      await refresh().catch(() => {});
    } finally {
      setBusyId(null);
    }
  };

  const outOfStock = cart.items.some((item) => item.quantity > (item.availableStock ?? 0));

  if (cart.items.length === 0) {
    return (
      <Card>
        <EmptyState
          icon="shopping_cart"
          title="Giỏ hàng đang trống"
          description="Chọn vài cuốn sách bạn thích nhé."
          action={
            <Link to="/" className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">
              Xem sách
            </Link>
          }
        />
      </Card>
    );
  }

  return (
    <div className="grid grid-cols-[1fr_340px] items-start gap-6">
      <Card className="overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <h1 className="text-lg font-bold text-slate-900">Giỏ hàng ({cart.totalQuantity} cuốn)</h1>
          <Button variant="danger-ghost" size="sm" icon="remove_shopping_cart" onClick={() => setClearing(true)}>
            Xóa hết
          </Button>
        </div>
        <ul className="divide-y divide-slate-100">
          {cart.items.map((item) => {
            const max = item.availableStock ?? 0;
            const tooMany = item.quantity > max;
            return (
              <li key={item.id} className="flex items-center gap-4 px-5 py-4">
                <BookCover src={item.image} title={item.title} className="h-24 w-[72px] shrink-0 rounded-md" />
                <div className="min-w-0 flex-1">
                  <Link to={`/books/${item.bookId}`} className="line-clamp-2 font-semibold text-slate-900 hover:text-blue-700">
                    {item.title}
                  </Link>
                  <p className="text-sm text-slate-500">{formatCurrency(item.unitPrice)}</p>
                  {tooMany ? <p className="text-xs font-medium text-red-600">Chỉ còn {max} cuốn, vui lòng giảm số lượng</p> : null}
                </div>
                <div className="flex items-center rounded-lg border border-slate-200">
                  <IconButton icon="remove" label={`Giảm ${item.title}`} disabled={busyId === item.id || item.quantity <= 1} onClick={() => run(item.id, () => shopApi.updateCartItem(item.id, item.quantity - 1))} />
                  <span className="w-10 text-center text-sm font-semibold tabular-nums">{item.quantity}</span>
                  <IconButton icon="add" label={`Tăng ${item.title}`} disabled={busyId === item.id || item.quantity >= max} onClick={() => run(item.id, () => shopApi.updateCartItem(item.id, item.quantity + 1))} />
                </div>
                <span className="w-28 text-right font-semibold text-slate-900">{formatCurrency(item.lineTotal)}</span>
                <IconButton icon="delete" tone="red" label={`Xóa ${item.title}`} disabled={busyId === item.id} onClick={() => run(item.id, () => shopApi.removeCartItem(item.id))} />
              </li>
            );
          })}
        </ul>
      </Card>

      <Card className="sticky top-24 space-y-4 p-5">
        <h2 className="font-bold text-slate-900">Tóm tắt</h2>
        <div className="flex justify-between text-sm text-slate-600">
          <span>Tạm tính</span>
          <span>{formatCurrency(cart.totalPrice)}</span>
        </div>
        <div className="flex justify-between text-sm text-slate-600">
          <span>Phí giao hàng</span>
          <span>Miễn phí</span>
        </div>
        <div className="flex justify-between border-t border-slate-100 pt-3 text-lg font-bold text-slate-900">
          <span>Tổng cộng</span>
          <span className="text-blue-700">{formatCurrency(cart.totalPrice)}</span>
        </div>
        <Button variant="primary" icon="shopping_bag" className="w-full" disabled={outOfStock} onClick={() => navigate('/checkout')}>
          Đặt hàng
        </Button>
      </Card>

      {clearing ? (
        <ConfirmDialog
          danger
          title="Xóa giỏ hàng"
          confirmLabel="Xóa hết"
          message="Xóa toàn bộ sách trong giỏ?"
          onConfirm={async () => {
            await run('clear', () => shopApi.clearCart());
            setClearing(false);
          }}
          onCancel={() => setClearing(false)}
        />
      ) : null}
    </div>
  );
}
