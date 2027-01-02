import { useState } from 'react';
import ConfirmDialog from '../../components/ConfirmDialog.jsx';
import MaterialIcon from '../../components/MaterialIcon.jsx';
import Modal from '../../components/Modal.jsx';
import Badge from '../../components/ui/Badge.jsx';
import Button from '../../components/ui/Button.jsx';
import BlockchainPanel from './BlockchainPanel.jsx';
import CryptoPaymentInfo from './CryptoPaymentInfo.jsx';
import { formatCurrency, formatDateTime } from '../../lib/format.js';
import {
  awaitsTransferConfirmation,
  metaOf,
  ORDER_STATUS,
  PAYMENT_METHOD,
  PAYMENT_STATUS,
  STATUS_ACTIONS,
} from './orderMeta.js';

function InfoRow({ label, children }) {
  return (
    <div className="flex gap-3 py-1.5 text-sm">
      <dt className="w-32 shrink-0 text-slate-500">{label}</dt>
      <dd className="min-w-0 flex-1 font-medium break-words text-slate-900">{children || '—'}</dd>
    </div>
  );
}

function Section({ title, icon, className = '', children }) {
  return (
    <section className={`rounded-xl border border-slate-200 p-4 ${className}`}>
      <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-900">
        <MaterialIcon className="text-[18px] text-blue-600">{icon}</MaterialIcon>
        {title}
      </h3>
      {children}
    </section>
  );
}

/**
 * Chi tiết 1 đơn hàng + các thao tác của admin.
 * Chỉ hiện các nút chuyển trạng thái mà backend cho phép (order.nextStatuses).
 */
export default function OrderDetailModal({ order, busy, onClose, onChangeStatus, onConfirmPayment, onCryptoSync, onViewInvoice, onDownloadInvoice }) {
  const [confirming, setConfirming] = useState(null); // 'CANCELLED' | 'PAYMENT'
  const status = metaOf(ORDER_STATUS, order.status);
  const payment = metaOf(PAYMENT_STATUS, order.paymentStatus);
  const method = PAYMENT_METHOD[order.paymentMethod] ?? { long: order.paymentMethod };
  const needsPayment = awaitsTransferConfirmation(order);
  const session = order.paymentSession;

  const runAction = (next) => {
    if (next === 'CANCELLED') setConfirming('CANCELLED');
    else onChangeStatus(order, next);
  };

  const footer = (
    <>
      <Button variant="ghost" icon="visibility" onClick={() => onViewInvoice(order)}>
        Xem hóa đơn
      </Button>
      <Button icon="download" onClick={() => onDownloadInvoice(order)}>
        Tải PDF
      </Button>
      <span className="mx-1 w-px self-stretch bg-slate-200" />
      {needsPayment ? (
        <Button variant="primary" icon="price_check" disabled={busy} onClick={() => setConfirming('PAYMENT')}>
          Xác nhận đã nhận tiền
        </Button>
      ) : null}
      {(order.nextStatuses ?? []).map((next) => {
        const action = STATUS_ACTIONS[next];
        // Đơn chuyển khoản phải nhận tiền trước rồi mới xác nhận đơn (backend cũng chặn)
        const blocked = next === 'CONFIRMED' && needsPayment;
        return (
          <Button
            key={next}
            variant={action?.variant ?? 'secondary'}
            icon={action?.icon}
            disabled={busy || blocked}
            title={blocked ? 'Cần xác nhận đã nhận tiền chuyển khoản trước' : undefined}
            onClick={() => runAction(next)}
          >
            {action?.label ?? next}
          </Button>
        );
      })}
    </>
  );

  return (
    <>
      <Modal
        size="lg"
        icon="receipt_long"
        title={`Đơn hàng ${order.orderCode}`}
        description={`Đặt lúc ${formatDateTime(order.createdAt)}`}
        onClose={onClose}
        footer={footer}
      >
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <Badge tone={status.tone} dot>
            {status.label}
          </Badge>
          <Badge tone={payment.tone}>{payment.label}</Badge>
          <span className="text-xs text-slate-500">· {method.long}</span>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <Section title="Khách hàng" icon="person">
            <dl>
              <InfoRow label="Họ tên">{order.customerName}</InfoRow>
              <InfoRow label="Email">{order.customerEmail}</InfoRow>
              <InfoRow label="Số điện thoại">{order.phone}</InfoRow>
              <InfoRow label="Địa chỉ giao">{order.address}</InfoRow>
            </dl>
          </Section>

          <Section title="Thanh toán" icon="payments">
            <dl>
              <InfoRow label="Phương thức">{method.long}</InfoRow>
              <InfoRow label="Mã tham chiếu">{order.paymentReference}</InfoRow>
              <InfoRow label="Thanh toán lúc">{formatDateTime(order.paidAt)}</InfoRow>
              {session?.providerTransactionId ? <InfoRow label="Người xác nhận">{session.providerTransactionId.replace(/^MANUAL:/, '')}</InfoRow> : null}
            </dl>
            {needsPayment && session?.qrUrl ? (
              <div className="mt-3 flex items-center gap-3 rounded-lg bg-amber-50 p-3 ring-1 ring-amber-100">
                <img src={session.qrUrl} alt={`Mã QR chuyển khoản ${order.orderCode}`} className="h-24 w-24 rounded-md bg-white object-contain" />
                <p className="text-xs leading-relaxed text-amber-800">
                  Đối chiếu sao kê: <b>{formatCurrency(session.amount)}</b> vào tài khoản <b>{session.accountNumber}</b> ({session.bankName}), nội dung{' '}
                  <b>{session.reference}</b>. Nhận đúng tiền rồi mới bấm “Xác nhận đã nhận tiền”.
                </p>
              </div>
            ) : null}
            {order.cryptoPayment ? (
              <div className="mt-3 border-t border-slate-100 pt-3">
                <CryptoPaymentInfo crypto={order.cryptoPayment} onSync={onCryptoSync ? () => onCryptoSync(order) : undefined} syncing={busy} />
              </div>
            ) : null}
          </Section>
        </div>

        <Section title={`Sản phẩm (${order.itemCount} cuốn)`} icon="menu_book" className="mt-4">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-100 text-left text-xs text-slate-500">
                <th className="py-2 font-semibold">Sách</th>
                <th className="py-2 text-center font-semibold">SL</th>
                <th className="py-2 text-right font-semibold">Đơn giá</th>
                <th className="py-2 text-right font-semibold">Thành tiền</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(order.items ?? []).map((item) => (
                <tr key={item.id}>
                  <td className="py-2.5">
                    <div className="flex items-center gap-3">
                      <div className="h-10 w-7 shrink-0 overflow-hidden rounded bg-slate-100 ring-1 ring-slate-200">
                        {item.image ? <img src={item.image} alt="" className="h-full w-full object-cover" /> : null}
                      </div>
                      <span className="font-medium text-slate-900">{item.title}</span>
                    </div>
                  </td>
                  <td className="py-2.5 text-center tabular-nums">{item.quantity}</td>
                  <td className="py-2.5 text-right whitespace-nowrap tabular-nums">{formatCurrency(item.price)}</td>
                  <td className="py-2.5 text-right font-semibold whitespace-nowrap tabular-nums">{formatCurrency(item.lineTotal)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="mt-3 flex justify-end gap-6 border-t border-slate-100 pt-3 text-sm">
            <span className="text-slate-500">Tổng cộng</span>
            <span className="text-lg font-bold text-blue-600 tabular-nums">{formatCurrency(order.totalPrice)}</span>
          </div>
        </Section>

        <BlockchainPanel order={order} />
      </Modal>

      {confirming === 'CANCELLED' ? (
        <ConfirmDialog
          danger
          busy={busy}
          title="Hủy đơn hàng"
          confirmLabel="Hủy đơn"
          message={`Hủy đơn ${order.orderCode}? Sách sẽ được trả lại kho.${order.paymentStatus === 'PAID' ? ' Đơn đã thanh toán sẽ chuyển sang "Đã hoàn tiền" - nhớ hoàn tiền cho khách.' : ''}`}
          onConfirm={() => {
            setConfirming(null);
            onChangeStatus(order, 'CANCELLED');
          }}
          onCancel={() => setConfirming(null)}
        />
      ) : null}
      {confirming === 'PAYMENT' ? (
        <ConfirmDialog
          busy={busy}
          title="Xác nhận đã nhận tiền"
          confirmLabel="Đã nhận tiền"
          message={`Bạn đã kiểm tra sao kê và nhận đủ ${formatCurrency(order.totalPrice)} với nội dung ${order.paymentReference || order.orderCode}? Đơn sẽ chuyển sang "Đã xác nhận".`}
          onConfirm={() => {
            setConfirming(null);
            onConfirmPayment(order);
          }}
          onCancel={() => setConfirming(null)}
        />
      ) : null}
    </>
  );
}
