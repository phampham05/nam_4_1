import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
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
import { useDebouncedValue } from '../../hooks/useDebouncedValue.js';
import { useKeyboardShortcuts } from '../../hooks/useKeyboardShortcuts.js';
import { saveBlob } from '../../lib/api.js';
import { errorMessage } from '../../lib/errors.js';
import { formatCompactCurrency, formatCurrency, formatDateTime } from '../../lib/format.js';
import OrderDetailModal from './OrderDetailModal.jsx';
import { metaOf, ORDER_STATUS, PAYMENT_METHOD, PAYMENT_STATUS } from './orderMeta.js';
import { ordersApi } from './ordersApi.js';

const EMPTY_PAGE = { content: [], page: 0, size: 10, totalElements: 0, totalPages: 0 };

/** Ô chọn lọc theo 1 bảng nhãn (trạng thái đơn / thanh toán / phương thức) */
function FilterSelect({ label, value, onChange, options, allLabel, className = 'w-40' }) {
  return (
    <select aria-label={label} className={`${selectClass} ${className}`} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{allLabel}</option>
      {Object.entries(options).map(([key, meta]) => (
        <option key={key} value={key}>
          {meta.label}
        </option>
      ))}
    </select>
  );
}

export default function OrdersPage() {
  const toast = useToast();
  const searchRef = useRef(null);
  const refreshingRef = useRef(false);
  const [searchParams, setSearchParams] = useSearchParams();
  const urlQuery = searchParams.get('q') ?? '';

  const [search, setSearch] = useState(urlQuery);
  const debouncedSearch = useDebouncedValue(search.trim());
  const [status, setStatus] = useState('');
  const [paymentStatus, setPaymentStatus] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('');
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(10);
  const [reloadKey, setReloadKey] = useState(0);

  const [data, setData] = useState(EMPTY_PAGE);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [detail, setDetail] = useState(null); // đơn đang mở chi tiết
  const [busy, setBusy] = useState(false);

  const orders = data.content;
  const hasFilters = Boolean(search.trim() || status || paymentStatus || paymentMethod);
  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  // Tìm nhanh từ thanh trên cùng (?q=) -> điền vào ô tìm kiếm
  useEffect(() => {
    setSearch(urlQuery);
  }, [urlQuery]);

  useEffect(() => {
    setPage(0);
    if (debouncedSearch !== urlQuery) setSearchParams(debouncedSearch ? { q: debouncedSearch } : {}, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    ordersApi
      .list({ q: debouncedSearch, status, paymentStatus, paymentMethod, page, size })
      .then((result) => {
        if (cancelled) return;
        setData(result);
        if (refreshingRef.current) {
          refreshingRef.current = false;
          toast.success(`Đã cập nhật danh sách (${result.totalElements} đơn)`);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        refreshingRef.current = false;
        setError(errorMessage(err));
      })
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [debouncedSearch, status, paymentStatus, paymentMethod, page, size, reloadKey, toast]);

  useEffect(() => {
    ordersApi.stats().then(setStats).catch(() => setStats(null));
  }, [reloadKey]);

  const withFilterReset = (setter) => (value) => {
    setter(value);
    setPage(0);
  };

  const clearFilters = () => {
    setSearch('');
    setStatus('');
    setPaymentStatus('');
    setPaymentMethod('');
    setPage(0);
  };

  /** Lọc nhanh khi bấm vào thẻ số liệu */
  const quickFilter = (next) => {
    clearFilters();
    if (next.status) setStatus(next.status);
    if (next.paymentStatus) setPaymentStatus(next.paymentStatus);
    if (next.paymentMethod) setPaymentMethod(next.paymentMethod);
  };

  const openDetail = async (order) => {
    setDetail(order); // hiện ngay dữ liệu trong danh sách, rồi tải bản mới nhất
    try {
      setDetail(await ordersApi.get(order.orderId));
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  /** Chạy 1 thao tác trên đơn rồi cập nhật cả hộp thoại lẫn danh sách */
  const runOnOrder = async (action, successMessage) => {
    setBusy(true);
    try {
      const updated = await action();
      setDetail(updated);
      toast.success(successMessage(updated));
      reload();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const changeStatus = (order, next) =>
    runOnOrder(
      () => ordersApi.updateStatus(order.orderId, next),
      (updated) => `Đơn ${updated.orderCode}: ${metaOf(ORDER_STATUS, updated.status).label}`,
    );

  const confirmPayment = (order) =>
    runOnOrder(() => ordersApi.confirmPayment(order.orderId), (updated) => `Đã xác nhận thanh toán đơn ${updated.orderCode}`);

  // 7D: đọc lại contract OrderPayment, làm lại giải ngân / hoàn tiền ETH bị lỗi
  const cryptoSync = (order) =>
    runOnOrder(() => ordersApi.cryptoSync(order.orderId), (updated) => `Đã đồng bộ thanh toán ETH của đơn ${updated.orderCode}`);

  /** Mở PDF ở tab mới. Mở tab TRƯỚC khi tải để trình duyệt không chặn popup. */
  const viewInvoice = async (order) => {
    const tab = window.open('', '_blank');
    try {
      const { blob } = await ordersApi.invoice(order.orderId);
      const url = URL.createObjectURL(blob);
      if (tab) tab.location.href = url;
      else saveBlob(blob, `hoa-don-${order.orderCode}.pdf`);
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (err) {
      tab?.close();
      toast.error(errorMessage(err));
    }
  };

  const downloadInvoice = async (order) => {
    try {
      const { blob, fileName } = await ordersApi.invoice(order.orderId);
      saveBlob(blob, fileName || `hoa-don-${order.orderCode}.pdf`);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const handleRefresh = () => {
    refreshingRef.current = true;
    reload();
  };

  useKeyboardShortcuts({
    escape: () => setDetail(null),
    search: () => {
      if (detail) return false;
      searchRef.current?.focus();
      searchRef.current?.select();
      return true;
    },
    prevPage: () => !detail && page > 0 && setPage(page - 1),
    nextPage: () => !detail && page + 1 < data.totalPages && setPage(page + 1),
  });

  const statsLoading = stats === null;

  return (
    <>
      <PageHeader
        title="Đơn hàng"
        description="Theo dõi, xác nhận thanh toán và cập nhật trạng thái giao hàng."
        actions={
          <Button icon="refresh" iconClassName={loading ? 'animate-spin' : ''} disabled={loading} onClick={handleRefresh}>
            Làm mới
          </Button>
        }
      />

      <div className="mb-6 grid grid-cols-4 gap-4">
        <StatCard onClick={() => quickFilter({ status: 'PENDING' })} title="Bấm để lọc nhanh" icon="pending_actions" tone="amber" label="Chờ xử lý" loading={statsLoading} value={stats?.waitingOrders} hint="Đơn mới cần xác nhận" />
        <StatCard onClick={() => quickFilter({ paymentMethod: 'BANK_TRANSFER', paymentStatus: 'PENDING' })} title="Bấm để lọc nhanh" icon="qr_code_2" tone="blue" label="Chờ chuyển khoản" loading={statsLoading} value={stats?.awaitingTransfer} hint="Cần đối chiếu sao kê ngân hàng" />
        <StatCard onClick={() => quickFilter({ status: 'SHIPPING' })} title="Bấm để lọc nhanh" icon="local_shipping" tone="red" label="Đang giao" loading={statsLoading} value={stats?.shippingOrders} hint={stats ? `${stats.completedOrders} đơn đã hoàn thành` : null} />
        <StatCard
          icon="payments"
          tone="green"
          label="Doanh thu đã thu"
          loading={statsLoading}
          value={formatCompactCurrency(stats?.revenue)}
          hint={stats ? `Tổng ${stats.totalOrders} đơn · ${stats.cancelledOrders} đã hủy` : null}
        />
      </div>

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 p-4">
          <label className="flex min-w-[260px] flex-1 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 transition focus-within:border-blue-500 focus-within:bg-white focus-within:ring-4 focus-within:ring-blue-500/10">
            <MaterialIcon className="text-[20px] text-slate-400">search</MaterialIcon>
            <input
              ref={searchRef}
              type="search"
              aria-label="Tìm kiếm đơn hàng"
              placeholder="Mã đơn (DH-...), email, tên khách, số điện thoại..."
              className="w-full bg-transparent text-sm outline-none placeholder:text-slate-400"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
          <div className="flex shrink-0 items-center gap-2">
            <FilterSelect label="Lọc theo trạng thái đơn" allLabel="Mọi trạng thái" value={status} onChange={withFilterReset(setStatus)} options={ORDER_STATUS} />
            <FilterSelect label="Lọc theo thanh toán" className="w-44" allLabel="Mọi thanh toán" value={paymentStatus} onChange={withFilterReset(setPaymentStatus)} options={PAYMENT_STATUS} />
            <FilterSelect
              label="Lọc theo phương thức"
              allLabel="Mọi phương thức"
              className="w-48"
              value={paymentMethod}
              onChange={withFilterReset(setPaymentMethod)}
              options={PAYMENT_METHOD}
            />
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
                <th className="px-3 py-3">Mã đơn</th>
                <th className="px-3 py-3">Khách hàng</th>
                <th className="px-3 py-3">Ngày đặt</th>
                <th className="px-3 py-3 text-center">Số sách</th>
                <th className="px-3 py-3 text-right">Tổng tiền</th>
                <th className="px-3 py-3">Thanh toán</th>
                <th className="px-3 py-3">Trạng thái</th>
                <th className="sticky right-0 bg-slate-50 px-3 py-3 text-right shadow-[inset_1px_0_0_0_#f1f5f9]">Thao tác</th>
              </tr>
            </thead>
            <tbody className={`divide-y divide-slate-100 transition-opacity ${loading && orders.length > 0 ? 'opacity-60' : ''}`}>
              {!loading && orders.length === 0 ? (
                <tr>
                  <td colSpan={8}>
                    <EmptyState
                      icon="receipt_long"
                      title="Không có đơn hàng phù hợp"
                      description={hasFilters ? 'Thử đổi từ khóa hoặc xóa bộ lọc.' : 'Chưa có đơn hàng nào.'}
                      action={
                        hasFilters ? (
                          <Button icon="filter_alt_off" onClick={clearFilters}>
                            Xóa bộ lọc
                          </Button>
                        ) : null
                      }
                    />
                  </td>
                </tr>
              ) : null}
              {orders.map((order) => {
                const st = metaOf(ORDER_STATUS, order.status);
                const pay = metaOf(PAYMENT_STATUS, order.paymentStatus);
                const method = PAYMENT_METHOD[order.paymentMethod];
                return (
                  <tr key={order.orderId} className="group cursor-pointer bg-white transition-colors hover:bg-slate-50" onClick={() => openDetail(order)}>
                    <td className="px-3 py-3 font-mono text-xs font-semibold text-slate-900">{order.orderCode}</td>
                    <td className="px-3 py-3">
                      <p className="max-w-[220px] truncate font-semibold text-slate-900">{order.customerName || order.customerEmail || '—'}</p>
                      <p className="max-w-[220px] truncate text-xs text-slate-500">{order.phone}</p>
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap text-slate-600">{formatDateTime(order.createdAt)}</td>
                    <td className="px-3 py-3 text-center tabular-nums">{order.itemCount}</td>
                    <td className="px-3 py-3 text-right font-semibold whitespace-nowrap text-slate-900 tabular-nums">{formatCurrency(order.totalPrice)}</td>
                    <td className="px-3 py-3">
                      <div className="flex flex-col items-start gap-1">
                        <Badge tone={pay.tone}>{pay.label}</Badge>
                        <span className="flex items-center gap-1 text-xs whitespace-nowrap text-slate-500">
                          <MaterialIcon className="text-[14px]">{method?.icon ?? 'payments'}</MaterialIcon>
                          {method?.label ?? order.paymentMethod}
                        </span>
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <Badge tone={st.tone} dot>
                        {st.label}
                      </Badge>
                    </td>
                    <td className="sticky right-0 bg-inherit px-3 py-3 shadow-[inset_1px_0_0_0_#f1f5f9]" onClick={(e) => e.stopPropagation()}>
                      <div className="flex justify-end gap-0.5">
                        <IconButton icon="visibility" label={`Xem đơn ${order.orderCode}`} onClick={() => openDetail(order)} />
                        <IconButton icon="picture_as_pdf" tone="blue" label={`Hóa đơn ${order.orderCode}`} onClick={() => viewInvoice(order)} />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <Pagination
          unit="đơn"
          page={data.page ?? page}
          size={size}
          totalElements={data.totalElements}
          totalPages={data.totalPages}
          onPageChange={setPage}
          onSizeChange={(s) => {
            setSize(s);
            setPage(0);
          }}
        />
      </Card>

      {detail ? (
        <OrderDetailModal
          order={detail}
          busy={busy}
          onClose={() => setDetail(null)}
          onChangeStatus={changeStatus}
          onConfirmPayment={confirmPayment}
          onCryptoSync={cryptoSync}
          onViewInvoice={viewInvoice}
          onDownloadInvoice={downloadInvoice}
        />
      ) : null}
    </>
  );
}
