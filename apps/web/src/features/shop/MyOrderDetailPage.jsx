import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import ConfirmDialog from '../../components/ConfirmDialog.jsx';
import MaterialIcon from '../../components/MaterialIcon.jsx';
import { useToast } from '../../components/Toast.jsx';
import Badge from '../../components/ui/Badge.jsx';
import Button from '../../components/ui/Button.jsx';
import Card from '../../components/ui/Card.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import { saveBlob } from '../../lib/api.js';
import { errorMessage } from '../../lib/errors.js';
import { formatCurrency, formatDateTime } from '../../lib/format.js';
import { metaOf, ORDER_STATUS, PAYMENT_METHOD, PAYMENT_STATUS } from '../orders/orderMeta.js';
import CryptoPaymentInfo from '../orders/CryptoPaymentInfo.jsx';
import BookCover from './BookCover.jsx';
import CryptoPayBox from './CryptoPayBox.jsx';
import { shopApi } from './shopApi.js';

const STEPS = ['PENDING', 'CONFIRMED', 'SHIPPING', 'COMPLETED'];
const POLL_MS = 5000;

/** Thanh tiến trình đơn: Đặt hàng → Đã xác nhận → Đang giao → Hoàn thành */
function StatusSteps({ status }) {
  if (status === 'CANCELLED') {
    return <p className="rounded-lg bg-red-50 px-4 py-3 text-sm font-medium text-red-700">Đơn hàng đã bị hủy.</p>;
  }
  const current = STEPS.indexOf(status === 'PENDING_PAYMENT' ? 'PENDING' : status);
  const labels = ['Đặt hàng', 'Đã xác nhận', 'Đang giao', 'Hoàn thành'];
  return (
    <ol className="flex items-center">
      {labels.map((label, index) => {
        const done = index <= current;
        return (
          <li key={label} className="flex flex-1 items-center last:flex-none">
            <span className={`flex h-8 w-8 items-center justify-center rounded-full text-sm font-bold ${done ? 'bg-blue-600 text-white' : 'bg-slate-200 text-slate-500'}`}>
              {done ? <MaterialIcon className="text-[18px]">check</MaterialIcon> : index + 1}
            </span>
            <span className={`ml-2 text-sm font-medium ${done ? 'text-slate-900' : 'text-slate-400'}`}>{label}</span>
            {index < labels.length - 1 ? <span className={`mx-3 h-0.5 flex-1 ${index < current ? 'bg-blue-600' : 'bg-slate-200'}`} /> : null}
          </li>
        );
      })}
    </ol>
  );
}

/** Khung chuyển khoản VietQR: mã QR + thông tin tài khoản + nội dung chuyển khoản (đối chiếu tự động ở gói 7B) */
function BankTransferBox({ orderId }) {
  const [session, setSession] = useState(undefined);
  const [error, setError] = useState('');
  useEffect(() => {
    // API trả về CẢ ĐƠN HÀNG (đã tạo / gia hạn phiên thanh toán); thông tin QR nằm ở order.paymentSession
    shopApi
      .paymentSession(orderId)
      .then((order) => setSession(order?.paymentSession ?? null))
      .catch((err) => setError(errorMessage(err)));
  }, [orderId]);

  if (error) return <p className="text-sm text-red-600">{error}</p>;
  if (session === undefined) return <p className="text-sm text-slate-500">Đang tạo mã thanh toán...</p>;
  if (!session) return <p className="text-sm text-slate-500">Chưa tạo được mã thanh toán, vui lòng tải lại trang.</p>;
  return (
    <div className="flex gap-6 rounded-xl border border-amber-200 bg-amber-50/60 p-5">
      {session.qrUrl ? <img src={session.qrUrl} alt="Mã QR chuyển khoản" className="h-48 w-48 shrink-0 rounded-lg bg-white object-contain p-1" /> : null}
      <div className="space-y-1.5 text-sm">
        <p className="text-base font-bold text-slate-900">Quét mã QR bằng app ngân hàng để thanh toán</p>
        <p>
          Ngân hàng: <b>{session.bankName}</b>
        </p>
        <p>
          Số tài khoản: <b className="font-mono">{session.accountNumber}</b>
        </p>
        <p>
          Chủ tài khoản: <b>{session.accountHolder}</b>
        </p>
        <p>
          Số tiền: <b className="text-blue-700">{formatCurrency(session.amount)}</b>
        </p>
        <p>
          Nội dung: <b className="rounded bg-white px-1.5 py-0.5 font-mono">{session.reference}</b>
        </p>
        <p className="pt-1 text-xs text-amber-800">Giữ nguyên số tiền và nội dung chuyển khoản. Trang này tự cập nhật khi cửa hàng nhận được tiền.</p>
        {session.expiresAt ? <p className="text-xs text-slate-500">Mã QR hết hạn lúc {formatDateTime(session.expiresAt)}</p> : null}
      </div>
    </div>
  );
}

/** Chi tiết 1 đơn của khách: tiến trình, thanh toán, sản phẩm, hủy đơn, tải hóa đơn, xác thực blockchain */
export default function MyOrderDetailPage() {
  const { id } = useParams();
  const location = useLocation();
  const toast = useToast();
  const [order, setOrder] = useState(null);
  const [error, setError] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => shopApi.myOrder(id).then(setOrder), [id]);

  useEffect(() => {
    load().catch((err) => setError(errorMessage(err)));
  }, [load]);

  // Đơn trả trước đang chờ tiền: tự hỏi lại server mỗi 5 giây để thấy "Đã thanh toán" ngay khi tiền về
  const waitingPayment = order?.paymentStatus === 'PENDING' && order?.status === 'PENDING_PAYMENT';
  useEffect(() => {
    if (!waitingPayment) return undefined;
    const timer = setInterval(() => {
      load().catch(() => {});
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [waitingPayment, load]);

  const cancel = async () => {
    setBusy(true);
    try {
      setOrder(await shopApi.cancelOrder(id));
      setCancelling(false);
      toast.success('Đã hủy đơn hàng');
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const downloadInvoice = async () => {
    try {
      const { blob, fileName } = await shopApi.invoice(id);
      saveBlob(blob, fileName || `hoa-don-${order.orderCode}.pdf`);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  if (error) return <EmptyState icon="error" title="Không tải được đơn hàng" description={error} action={<Link to="/orders" className="text-sm font-semibold text-blue-600">Về danh sách đơn</Link>} />;
  if (!order) return <p className="py-20 text-center text-sm text-slate-500">Đang tải...</p>;

  const status = metaOf(ORDER_STATUS, order.status);
  const payment =
    order.paymentMethod === 'CRYPTO_ETH' && order.paymentStatus === 'PENDING'
      ? { label: 'Chờ trả ETH', tone: 'amber' }
      : metaOf(PAYMENT_STATUS, order.paymentStatus);
  return (
    <div className="space-y-5">
      {location.state?.justPlaced ? (
        <p className="flex items-center gap-2 rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 ring-1 ring-emerald-200">
          <MaterialIcon className="text-[20px]">check_circle</MaterialIcon>
          Đặt hàng thành công! Mã đơn của bạn là <b>{order.orderCode}</b>.
        </p>
      ) : null}

      <div className="flex items-center justify-between">
        <div>
          <Link to="/orders" className="text-sm text-slate-500 hover:text-blue-600">
            ← Đơn hàng của tôi
          </Link>
          <h1 className="mt-1 text-xl font-bold text-slate-900">Đơn hàng {order.orderCode}</h1>
          <p className="text-sm text-slate-500">Đặt lúc {formatDateTime(order.createdAt)}</p>
        </div>
        <div className="flex items-center gap-2">
          <Badge tone={payment.tone}>{payment.label}</Badge>
          <Badge tone={status.tone} dot>
            {status.label}
          </Badge>
        </div>
      </div>

      <Card className="p-6">
        <StatusSteps status={order.status} />
      </Card>

      {waitingPayment && order.paymentMethod === 'BANK_TRANSFER' ? <BankTransferBox orderId={order.orderId} /> : null}
      {waitingPayment && order.paymentMethod === 'CRYPTO_ETH' ? (
        <CryptoPayBox
          order={order}
          onPaid={(paid) => {
            setOrder(paid);
            toast.success('Đã nhận thanh toán ETH, đơn hàng đã được xác nhận');
          }}
        />
      ) : null}
      {order.cryptoPayment && order.cryptoPayment.status !== 'QUOTED' ? (
        <Card className="p-5">
          <CryptoPaymentInfo crypto={order.cryptoPayment} />
        </Card>
      ) : null}

      <div className="grid grid-cols-[1fr_320px] items-start gap-5">
        <Card className="overflow-hidden">
          <h2 className="border-b border-slate-100 px-5 py-3 font-semibold text-slate-900">Sản phẩm ({order.itemCount})</h2>
          <ul className="divide-y divide-slate-100">
            {order.items.map((item) => (
              <li key={item.id} className="flex items-center gap-4 px-5 py-3">
                <BookCover src={item.image} title={item.title} className="h-16 w-12 shrink-0 rounded" />
                <Link to={`/books/${item.bookId}`} className="min-w-0 flex-1 truncate text-sm font-medium text-slate-900 hover:text-blue-700">
                  {item.title}
                </Link>
                <span className="text-sm text-slate-500">
                  {item.quantity} × {formatCurrency(item.price)}
                </span>
                <span className="w-28 text-right text-sm font-semibold">{formatCurrency(item.lineTotal)}</span>
              </li>
            ))}
          </ul>
          <div className="flex justify-between border-t border-slate-100 px-5 py-3 font-bold">
            <span>Tổng cộng</span>
            <span className="text-blue-700">{formatCurrency(order.totalPrice)}</span>
          </div>
        </Card>

        <div className="space-y-4">
          <Card className="space-y-2 p-5 text-sm">
            <h2 className="font-semibold text-slate-900">Giao hàng & thanh toán</h2>
            <p className="text-slate-600">
              <MaterialIcon className="mr-1 align-middle text-[16px]">call</MaterialIcon>
              {order.phone}
            </p>
            <p className="text-slate-600">
              <MaterialIcon className="mr-1 align-middle text-[16px]">location_on</MaterialIcon>
              {order.address}
            </p>
            <p className="text-slate-600">
              <MaterialIcon className="mr-1 align-middle text-[16px]">payments</MaterialIcon>
              {metaOf(PAYMENT_METHOD, order.paymentMethod).long}
            </p>
            {order.paidAt ? <p className="text-emerald-700">Đã thanh toán lúc {formatDateTime(order.paidAt)}</p> : null}
          </Card>

          <Card className="space-y-2 p-5">
            <Button icon="download" className="w-full" onClick={downloadInvoice}>
              Tải hóa đơn PDF
            </Button>
            {order.status === 'COMPLETED' ? (
              <Link
                to={`/verify/${order.orderCode}`}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
              >
                <MaterialIcon className="text-[18px]">verified_user</MaterialIcon>
                Xác thực hóa đơn trên Blockchain
              </Link>
            ) : (
              <p className="text-xs text-slate-500">Hóa đơn điện tử được ghi lên blockchain khi đơn hoàn thành.</p>
            )}
            {order.canCancel ? (
              <Button variant="danger-ghost" icon="cancel" className="w-full" onClick={() => setCancelling(true)}>
                Hủy đơn hàng
              </Button>
            ) : null}
          </Card>
        </div>
      </div>

      {cancelling ? (
        <ConfirmDialog
          danger
          busy={busy}
          title="Hủy đơn hàng"
          confirmLabel="Hủy đơn"
          message={`Hủy đơn ${order.orderCode}? Sách sẽ được trả lại kho.${order.paymentStatus === 'PAID' ? ' Đơn đã thanh toán: cửa hàng sẽ liên hệ hoàn tiền.' : ''}`}
          onConfirm={cancel}
          onCancel={() => setCancelling(false)}
        />
      ) : null}
    </div>
  );
}
