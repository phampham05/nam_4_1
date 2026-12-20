import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import MaterialIcon from '../../components/MaterialIcon.jsx';
import { useToast } from '../../components/Toast.jsx';
import Button from '../../components/ui/Button.jsx';
import Card from '../../components/ui/Card.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import StatCard from '../../components/ui/StatCard.jsx';
import { errorMessage } from '../../lib/errors.js';
import { formatCompactCurrency, formatCurrency } from '../../lib/format.js';
import { dashboardApi } from './dashboardApi.js';
import RevenueChart from './RevenueChart.jsx';

const RANGES = [
  ['7d', '7 ngày'],
  ['30d', '30 ngày'],
  ['12m', '12 tháng'],
];

/** Việc cần làm: [khóa trong API, nhãn, icon, đường dẫn tới trang xử lý] */
const TODOS = [
  ['pendingOrders', 'Đơn mới chờ xác nhận', 'pending_actions', '/admin/orders'],
  ['awaitingTransfer', 'Chuyển khoản chờ đối chiếu', 'qr_code_2', '/admin/orders'],
  ['ordersToShip', 'Đơn đã xác nhận, chờ giao', 'local_shipping', '/admin/orders'],
  ['newReviews', 'Đánh giá mới trong 7 ngày', 'reviews', '/admin/reviews'],
  ['unansweredReviews', 'Đánh giá chưa trả lời', 'chat', '/admin/reviews'],
];

function SectionTitle({ icon, children, action }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-3">
      <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
        <MaterialIcon className="text-[18px] text-blue-600">{icon}</MaterialIcon>
        {children}
      </h2>
      {action}
    </div>
  );
}

function BookThumb({ image }) {
  return (
    <div className="h-10 w-7 shrink-0 overflow-hidden rounded bg-slate-100 ring-1 ring-slate-200">
      {image ? <img src={image} alt="" className="h-full w-full object-cover" loading="lazy" /> : null}
    </div>
  );
}

export default function DashboardPage() {
  const toast = useToast();
  const [range, setRange] = useState('30d');
  const [reloadKey, setReloadKey] = useState(0);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showTable, setShowTable] = useState(false);
  const refreshingRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    dashboardApi
      .get(range)
      .then((result) => {
        if (cancelled) return;
        setData(result);
        setError('');
        if (refreshingRef.current) toast.success('Đã cập nhật số liệu');
      })
      .catch((err) => !cancelled && setError(errorMessage(err)))
      .finally(() => {
        refreshingRef.current = false;
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [range, reloadKey, toast]);

  const refresh = useCallback(() => {
    refreshingRef.current = true;
    setReloadKey((k) => k + 1);
  }, []);

  const rangeLabel = RANGES.find(([key]) => key === range)?.[1];
  const revenue = data?.revenue;
  const todos = data?.todos;

  return (
    <>
      <PageHeader
        title="Tổng quan"
        description="Doanh thu, sách bán chạy và những việc đang chờ xử lý."
        actions={
          <>
            <div role="group" aria-label="Khoảng thời gian" className="flex rounded-lg bg-slate-100 p-1">
              {RANGES.map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={range === key}
                  onClick={() => setRange(key)}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${range === key ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'}`}
                >
                  {label}
                </button>
              ))}
            </div>
            <Button icon="refresh" iconClassName={loading ? 'animate-spin' : ''} disabled={loading} onClick={refresh}>
              Làm mới
            </Button>
          </>
        }
      />

      {error ? (
        <p role="alert" className="mb-4 flex items-center gap-2 rounded-lg bg-red-50 px-3.5 py-2.5 text-sm text-red-700 ring-1 ring-red-100">
          <MaterialIcon className="text-[18px]">error</MaterialIcon>
          {error}
        </p>
      ) : null}

      <div className="mb-6 grid grid-cols-4 gap-4">
        <StatCard icon="payments" tone="green" label={`Doanh thu ${rangeLabel}`} loading={!data} value={formatCompactCurrency(revenue?.total)} hint="Đơn đã thanh toán, chưa hủy" />
        <StatCard icon="receipt_long" tone="blue" label="Đơn đã thanh toán" loading={!data} value={revenue?.paidOrders} hint={data ? `${revenue.ordersInRange} đơn mới trong ${rangeLabel}` : null} />
        <StatCard icon="pending_actions" tone="amber" label="Đơn chờ xác nhận" loading={!data} value={todos ? todos.pendingOrders + todos.awaitingTransfer : null} hint={todos ? `${todos.awaitingTransfer} đơn chuyển khoản` : null} />
        <StatCard icon="inventory_2" tone="red" label="Sách sắp hết" loading={!data} value={data?.lowStock.enabled ? data.lowStock.items.length : '—'} hint={data && !data.lowStock.enabled ? 'Cảnh báo đang tắt' : `Còn dưới ${data?.lowStock.threshold ?? 10} cuốn`} />
      </div>

      <Card className="mb-6 p-5">
        <SectionTitle
          icon="bar_chart"
          action={
            <Button size="sm" variant="ghost" icon={showTable ? 'bar_chart' : 'table_rows'} onClick={() => setShowTable((v) => !v)}>
              {showTable ? 'Xem biểu đồ' : 'Xem dạng bảng'}
            </Button>
          }
        >
          Doanh thu theo {range === '12m' ? 'tháng' : 'ngày'}
        </SectionTitle>
        {!revenue ? (
          <div className="h-56 animate-pulse rounded-lg bg-slate-50" />
        ) : showTable ? (
          <div className="thin-scroll max-h-64 overflow-y-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-white text-left text-xs text-slate-500">
                <tr>
                  <th className="py-2 font-semibold">{range === '12m' ? 'Tháng' : 'Ngày'}</th>
                  <th className="py-2 text-right font-semibold">Số đơn</th>
                  <th className="py-2 text-right font-semibold">Doanh thu</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {revenue.series.map((p) => (
                  <tr key={p.period}>
                    <td className="py-1.5">{p.label}</td>
                    <td className="py-1.5 text-right tabular-nums">{p.orders}</td>
                    <td className="py-1.5 text-right font-medium tabular-nums">{formatCurrency(p.revenue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <RevenueChart series={revenue.series} />
        )}
      </Card>

      <div className="grid grid-cols-3 gap-4">
        <Card className="p-5">
          <SectionTitle icon="trending_up">Sách bán chạy ({rangeLabel})</SectionTitle>
          {data && data.topBooks.length === 0 ? <EmptyState icon="menu_book" title="Chưa có sách được bán" description="Chưa có đơn đã thanh toán trong khoảng này." /> : null}
          <ol className="space-y-3">
            {data?.topBooks.map((book, index) => (
              <li key={book.bookId} className="flex items-center gap-3">
                <span className="w-4 text-sm font-bold text-slate-400">{index + 1}</span>
                <BookThumb image={book.image} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-slate-900" title={book.title}>
                    {book.title}
                  </p>
                  <p className="text-xs text-slate-500">
                    {book.sold} cuốn · {formatCompactCurrency(book.revenue)}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </Card>

        <Card className="p-5">
          <SectionTitle icon="checklist">Việc cần làm</SectionTitle>
          <ul className="space-y-1">
            {TODOS.filter(([key]) => todos?.[key] !== null && todos?.[key] !== undefined).map(([key, label, icon, to]) => (
              <li key={key}>
                <Link to={to} className="flex items-center gap-3 rounded-lg px-2 py-2 text-sm text-slate-700 transition hover:bg-slate-50">
                  <MaterialIcon className="text-[18px] text-slate-400">{icon}</MaterialIcon>
                  <span className="flex-1">{label}</span>
                  <b className={`min-w-7 rounded-full px-2 py-0.5 text-center text-xs ${todos[key] > 0 ? 'bg-blue-50 text-blue-700' : 'bg-slate-100 text-slate-500'}`}>{todos[key]}</b>
                </Link>
              </li>
            ))}
          </ul>
        </Card>

        <Card className="p-5">
          <SectionTitle icon="inventory_2" action={<Link to="/admin/books" className="text-xs font-semibold text-blue-600 hover:underline">Kho sách</Link>}>
            Sắp hết hàng
          </SectionTitle>
          {data && !data.lowStock.enabled ? <p className="text-sm text-slate-500">Cảnh báo đang tắt. Bật lại trong Cài đặt.</p> : null}
          {data?.lowStock.enabled && data.lowStock.items.length === 0 ? (
            <p className="text-sm text-slate-500">Không có sách nào dưới {data.lowStock.threshold} cuốn.</p>
          ) : null}
          <ul className="space-y-3">
            {data?.lowStock.items.map((book) => (
              <li key={book.bookId} className="flex items-center gap-3">
                <BookThumb image={book.image} />
                <p className="min-w-0 flex-1 truncate text-sm text-slate-900" title={book.title}>
                  {book.title}
                </p>
                <b className={`text-sm tabular-nums ${book.stock === 0 ? 'text-red-600' : 'text-amber-600'}`}>{book.stock === 0 ? 'Hết' : book.stock}</b>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}
