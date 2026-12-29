import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Badge from '../../components/ui/Badge.jsx';
import Card from '../../components/ui/Card.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import { errorMessage } from '../../lib/errors.js';
import { formatCurrency, formatDateTime } from '../../lib/format.js';
import { metaOf, ORDER_STATUS, PAYMENT_METHOD, PAYMENT_STATUS } from '../orders/orderMeta.js';
import BookCover from './BookCover.jsx';
import { shopApi } from './shopApi.js';

/** Danh sách đơn của chính khách hàng đang đăng nhập (mới nhất trước) */
export default function MyOrdersPage() {
  const [orders, setOrders] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    shopApi.myOrders().then((list) => setOrders(list ?? [])).catch((err) => setError(errorMessage(err)));
  }, []);

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold text-slate-900">Đơn hàng của tôi</h1>
      {error ? (
        <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </p>
      ) : null}
      {orders && orders.length === 0 ? (
        <Card>
          <EmptyState icon="receipt_long" title="Bạn chưa có đơn hàng nào" action={<Link to="/" className="text-sm font-semibold text-blue-600">Mua sách ngay</Link>} />
        </Card>
      ) : null}
      {(orders ?? []).map((order) => {
        const status = metaOf(ORDER_STATUS, order.status);
        const payment = metaOf(PAYMENT_STATUS, order.paymentStatus);
        return (
          <Link key={order.orderId} to={`/orders/${order.orderId}`} className="block">
            <Card className="flex items-center gap-5 p-4 transition hover:shadow-md">
              <div className="flex -space-x-3">
                {order.items.slice(0, 3).map((item) => (
                  <BookCover key={item.id} src={item.image} title={item.title} className="h-16 w-12 rounded-md ring-2 ring-white" />
                ))}
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-slate-900">
                  {order.orderCode} <span className="font-normal text-slate-400">· {formatDateTime(order.createdAt)}</span>
                </p>
                <p className="truncate text-sm text-slate-500">{order.items.map((i) => i.title).join(', ')}</p>
                <p className="text-xs text-slate-400">{metaOf(PAYMENT_METHOD, order.paymentMethod).long}</p>
              </div>
              <div className="flex flex-col items-end gap-1.5">
                <span className="font-bold text-slate-900">{formatCurrency(order.totalPrice)}</span>
                <span className="flex gap-1.5">
                  <Badge tone={payment.tone}>{payment.label}</Badge>
                  <Badge tone={status.tone} dot>
                    {status.label}
                  </Badge>
                </span>
              </div>
            </Card>
          </Link>
        );
      })}
    </div>
  );
}
