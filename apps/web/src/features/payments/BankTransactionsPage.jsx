import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import MaterialIcon from '../../components/MaterialIcon.jsx';
import Pagination from '../../components/Pagination.jsx';
import Badge from '../../components/ui/Badge.jsx';
import Button from '../../components/ui/Button.jsx';
import Card from '../../components/ui/Card.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import { selectClass } from '../../components/ui/styles.js';
import { useDebouncedValue } from '../../hooks/useDebouncedValue.js';
import { errorMessage } from '../../lib/errors.js';
import { formatCurrency, formatDateTime } from '../../lib/format.js';
import { metaOf, ORDER_STATUS } from '../orders/orderMeta.js';
import { BANK_TXN_RESULT, paymentsApi } from './paymentsApi.js';

const EMPTY_PAGE = { content: [], page: 0, size: 20, totalElements: 0, totalPages: 0, webhookConfigured: true };
const AUTO_REFRESH_MS = 10_000;

/**
 * Giai đoạn 7B - Giao dịch ngân hàng SePay báo về qua webhook.
 * Đơn đúng mã + đủ tiền đã được TỰ xác nhận; các giao dịch còn lại (sai số tiền, đơn đã hủy...) nằm ở đây
 * để admin đối chiếu và xử lý tay. Tự làm mới mỗi 10 giây.
 */
export default function BankTransactionsPage() {
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search.trim());
  const [result, setResult] = useState('');
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(20);
  const [reloadKey, setReloadKey] = useState(0);
  const [data, setData] = useState(EMPTY_PAGE);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    paymentsApi
      .bankTransactions({ q: debouncedSearch, result, page, size })
      .then((res) => {
        if (cancelled) return;
        setData(res);
        setError('');
      })
      .catch((err) => !cancelled && setError(errorMessage(err)))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [debouncedSearch, result, page, size, reloadKey]);

  useEffect(() => {
    const timer = setInterval(reload, AUTO_REFRESH_MS);
    return () => clearInterval(timer);
  }, [reload]);

  const rows = data.content;
  const hasFilters = Boolean(search.trim() || result);

  return (
    <>
      <PageHeader
        title="Giao dịch ngân hàng"
        description="Tiền chuyển khoản SePay báo về. Đúng mã đơn và đủ tiền thì đơn tự xác nhận; các trường hợp khác cần xử lý tay."
        actions={
          <Button icon="refresh" iconClassName={loading ? 'animate-spin' : ''} disabled={loading} onClick={reload}>
            Làm mới
          </Button>
        }
      />

      {!data.webhookConfigured ? (
        <p role="alert" className="mb-4 flex items-center gap-2 rounded-lg bg-amber-50 px-3.5 py-2.5 text-sm text-amber-800 ring-1 ring-amber-200">
          <MaterialIcon className="text-[18px]">warning</MaterialIcon>
          Webhook SePay đang tắt: chưa điền SEPAY_WEBHOOK_SECRET trong apps/api/.env. Đơn chuyển khoản vẫn cần xác nhận tay.
        </p>
      ) : null}

      <Card className="overflow-hidden">
        <div className="flex items-center gap-3 border-b border-slate-100 p-4">
          <label className="flex flex-1 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 transition focus-within:border-blue-500 focus-within:bg-white focus-within:ring-4 focus-within:ring-blue-500/10">
            <MaterialIcon className="text-[20px] text-slate-400">search</MaterialIcon>
            <input
              type="search"
              aria-label="Tìm giao dịch"
              placeholder="Nội dung chuyển khoản, mã đơn (DH-...), mã tham chiếu ngân hàng..."
              className="w-full bg-transparent text-sm outline-none placeholder:text-slate-400"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(0);
              }}
            />
          </label>
          <select
            aria-label="Lọc theo kết quả đối chiếu"
            className={`${selectClass} w-52`}
            value={result}
            onChange={(e) => {
              setResult(e.target.value);
              setPage(0);
            }}
          >
            <option value="">Mọi kết quả</option>
            {Object.entries(BANK_TXN_RESULT).map(([key, meta]) => (
              <option key={key} value={key}>
                {meta.label}
              </option>
            ))}
          </select>
        </div>

        {error ? (
          <p role="alert" className="m-4 flex items-center gap-2 rounded-lg bg-red-50 px-3.5 py-2.5 text-sm text-red-700 ring-1 ring-red-100">
            <MaterialIcon className="text-[18px]">error</MaterialIcon>
            {error}
          </p>
        ) : null}

        <table className="w-full border-collapse text-left text-sm">
          <thead className="bg-slate-50/80">
            <tr className="border-b border-slate-100 text-xs font-semibold whitespace-nowrap text-slate-500">
              <th className="px-3 py-3">Thời gian</th>
              <th className="px-3 py-3">Ngân hàng</th>
              <th className="px-3 py-3 text-right">Số tiền</th>
              <th className="px-3 py-3">Nội dung</th>
              <th className="px-3 py-3">Đơn hàng</th>
              <th className="px-3 py-3">Kết quả</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {!loading && rows.length === 0 ? (
              <tr>
                <td colSpan={6}>
                  <EmptyState
                    icon="account_balance"
                    title="Chưa có giao dịch"
                    description={hasFilters ? 'Thử đổi từ khóa hoặc bộ lọc.' : 'Khi SePay báo có tiền vào, giao dịch sẽ hiện ở đây.'}
                  />
                </td>
              </tr>
            ) : null}
            {rows.map((txn) => {
              const meta = metaOf(BANK_TXN_RESULT, txn.result);
              const orderSt = txn.orderStatus ? metaOf(ORDER_STATUS, txn.orderStatus) : null;
              return (
                <tr key={txn.id} className="bg-white align-top">
                  <td className="px-3 py-3 whitespace-nowrap text-slate-600">
                    <p>{txn.transactionTime ?? formatDateTime(txn.receivedAt)}</p>
                    <p className="font-mono text-[11px] text-slate-400">SePay #{txn.providerTransactionId}</p>
                  </td>
                  <td className="px-3 py-3">
                    <p className="font-medium text-slate-900">{txn.gateway ?? '—'}</p>
                    <p className="font-mono text-xs text-slate-500">{txn.accountNumber}</p>
                  </td>
                  <td className={`px-3 py-3 text-right font-semibold whitespace-nowrap tabular-nums ${txn.transferType === 'out' ? 'text-red-600' : 'text-emerald-700'}`}>
                    {txn.transferType === 'out' ? '-' : '+'}
                    {formatCurrency(txn.amount)}
                    {txn.orderTotal !== null && txn.orderTotal !== txn.amount ? (
                      <p className="text-xs font-normal text-amber-700">Đơn: {formatCurrency(txn.orderTotal)}</p>
                    ) : null}
                  </td>
                  <td className="max-w-[300px] px-3 py-3 break-words text-slate-700">{txn.content ?? '—'}</td>
                  <td className="px-3 py-3 whitespace-nowrap">
                    {txn.orderCode ? (
                      txn.orderId ? (
                        <Link to={`/admin/orders?q=${encodeURIComponent(txn.orderCode)}`} className="font-mono text-xs font-semibold text-blue-600 hover:underline">
                          {txn.orderCode}
                        </Link>
                      ) : (
                        <span className="font-mono text-xs text-slate-500">{txn.orderCode}</span>
                      )
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                    {orderSt ? (
                      <p className="mt-1">
                        <Badge tone={orderSt.tone}>{orderSt.label}</Badge>
                      </p>
                    ) : null}
                  </td>
                  <td className="px-3 py-3">
                    <Badge tone={meta.tone} dot>
                      {meta.label}
                    </Badge>
                    {meta.hint ? <p className="mt-1 max-w-[220px] text-xs text-slate-500">{meta.hint}</p> : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>

        <Pagination
          page={data.page}
          size={size}
          totalElements={data.totalElements}
          totalPages={data.totalPages}
          onPageChange={setPage}
          onSizeChange={(next) => {
            setSize(next);
            setPage(0);
          }}
          unit="giao dịch"
        />
      </Card>
    </>
  );
}
