import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Card from '../../components/ui/Card.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import { api } from '../../lib/api.js';
import { errorMessage } from '../../lib/errors.js';

const money = (n) => `${Number(n).toLocaleString('vi-VN')} ₫`;
const RANGES = { '7d': '7 ngày', '30d': '30 ngày', '12m': '12 tháng' };
const TODOS = [['pendingOrders', 'Đơn chờ xử lý', 'orders'], ['awaitingTransfer', 'Chuyển khoản chờ xác nhận', 'orders'], ['ordersToShip', 'Đơn chờ giao', 'orders'], ['newReviews', 'Đánh giá mới (7 ngày)', 'reviews'], ['unansweredReviews', 'Đánh giá chưa trả lời', 'reviews'], ['newContacts', 'Liên hệ mới', 'contacts']];

export default function DashboardPage() {
  const [range, setRange] = useState('30d');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let stale = false;
    api.get('/dashboard', { query: { range } })
      .then((d) => !stale && (setData(d), setError('')))
      .catch((e) => !stale && setError(errorMessage(e)));
    return () => { stale = true; };
  }, [range]);

  if (!data) return <p className="text-sm text-slate-500">{error || 'Đang tải...'}</p>;
  const { revenue, topBooks, todos, lowStock } = data;
  const max = Math.max(...revenue.series.map((p) => p.revenue), 1);
  const note = (text) => <p className="text-sm text-slate-500">{text}</p>;

  return (
    <>
      <PageHeader title="Tổng quan" description={`Doanh thu ${RANGES[data.range]}: ${money(revenue.total)} (${revenue.paidOrders} đơn đã thanh toán)`} />
      {error && <p className="mb-3 text-sm text-red-600">{error}</p>}
      <Card className="mb-4 p-5">
        <div className="mb-4 flex gap-2">
          {Object.entries(RANGES).map(([key, label]) => (
            <button key={key} type="button" aria-pressed={range === key} onClick={() => setRange(key)} className={`rounded-lg px-3 py-1 text-xs font-semibold ${range === key ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600'}`}>{label}</button>
          ))}
        </div>
        <div className="flex h-48 items-end gap-1 overflow-x-auto">
          {revenue.series.map((p, i) => (
            <div key={p.period} title={`${p.label}: ${money(p.revenue)}`} className="flex h-full min-w-3 flex-1 flex-col justify-end text-center">
              <div className="rounded-t bg-blue-500" style={{ height: `${(p.revenue / max) * 85}%` }} />
              <span className="h-4 text-[10px] whitespace-nowrap text-slate-500">{revenue.series.length <= 12 || i % 5 === 0 ? p.label : ''}</span>
            </div>
          ))}
        </div>
      </Card>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="p-5">
          <h2 className="mb-3 font-bold">Sách bán chạy</h2>
          {topBooks.length === 0 && note('Chưa có đơn đã thanh toán.')}
          <ol className="list-decimal space-y-2 pl-5 text-sm">{topBooks.map((b) => <li key={b.bookId}>{b.title} ({b.sold} cuốn)</li>)}</ol>
        </Card>
        <Card className="p-5">
          <h2 className="mb-3 font-bold">Việc cần làm</h2>
          {TODOS.filter(([key]) => todos[key] != null).map(([key, label, to]) => <Link key={key} to={`/admin/${to}`} className="flex justify-between py-1 text-sm hover:text-blue-600"><span>{label}</span><b>{todos[key]}</b></Link>)}
        </Card>
        <Card className="p-5">
          <h2 className="mb-3 font-bold">Sắp hết hàng</h2>
          {!lowStock.enabled ? note('Cảnh báo đang tắt trong Cài đặt.')
            : lowStock.items.length === 0 ? note(`Không có sách nào dưới ${lowStock.threshold} cuốn.`)
            : lowStock.items.map((b) => <p key={b.bookId} className="flex justify-between gap-3 py-1 text-sm"><span>{b.title}</span><b className="text-red-600">{b.stock}</b></p>)}
        </Card>
      </div>
    </>
  );
}
