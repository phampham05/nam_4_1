import { useCallback, useEffect, useState } from 'react';
import MaterialIcon from '../../components/MaterialIcon.jsx';
import Modal from '../../components/Modal.jsx';
import { useToast } from '../../components/Toast.jsx';
import Badge from '../../components/ui/Badge.jsx';
import Button from '../../components/ui/Button.jsx';
import HashValue from '../../components/ui/HashValue.jsx';
import { inputClass, labelClass } from '../../components/ui/styles.js';
import { errorMessage } from '../../lib/errors.js';
import { formatDateTime } from '../../lib/format.js';
import { ordersApi } from './ordersApi.js';

export const CHAIN_STATUS = {
  ISSUED: { label: 'Đã ghi lên blockchain', tone: 'green', icon: 'verified' },
  PENDING: { label: 'Chờ ghi lên blockchain', tone: 'amber', icon: 'schedule' },
  REVOKED: { label: 'Đã thu hồi', tone: 'red', icon: 'block' },
};

const MAX_REASON_BYTES = 200; // giới hạn của smart contract
const byteLength = (text) => new TextEncoder().encode(text).length;

function Row({ label, children }) {
  return (
    <div className="flex items-center gap-3 py-1 text-sm">
      <dt className="w-36 shrink-0 text-slate-500">{label}</dt>
      <dd className="min-w-0 flex-1 font-medium text-slate-900">{children || <span className="text-slate-400">—</span>}</dd>
    </div>
  );
}

/** Hộp thoại nhập lý do thu hồi (lý do được ghi CÔNG KHAI lên blockchain) */
function RevokeDialog({ orderCode, busy, onCancel, onConfirm }) {
  const [reason, setReason] = useState('');
  const bytes = byteLength(reason.trim());
  const valid = reason.trim().length >= 3 && bytes <= MAX_REASON_BYTES;
  return (
    <Modal
      size="sm"
      icon="block"
      title="Thu hồi hóa đơn"
      description={`Hóa đơn ${orderCode}`}
      onClose={onCancel}
      footer={
        <>
          <Button variant="ghost" onClick={onCancel}>
            Hủy
          </Button>
          <Button variant="danger" icon="block" disabled={!valid || busy} onClick={() => onConfirm(reason.trim())}>
            {busy ? 'Đang ghi...' : 'Thu hồi hóa đơn'}
          </Button>
        </>
      }
    >
      <p className="mb-3 text-sm leading-relaxed text-slate-600">
        Ghi thêm 1 giao dịch <b>thu hồi</b> lên blockchain (dữ liệu cũ không bị xóa). Trạng thái đơn hàng giữ nguyên. Không hoàn tác được.
      </p>
      <label className="block">
        <span className={labelClass}>Lý do thu hồi</span>
        <textarea
          className={`${inputClass} min-h-20`}
          value={reason}
          maxLength={200}
          placeholder="Vd: Khách trả hàng, đã hoàn tiền"
          onChange={(event) => setReason(event.target.value)}
        />
      </label>
      <div className="mt-1.5 flex items-start justify-between gap-3 text-xs">
        <span className="flex items-start gap-1 text-amber-700">
          <MaterialIcon className="text-[15px]">warning</MaterialIcon>
          Ai cũng đọc được lý do này. Không ghi tên, SĐT, địa chỉ của khách.
        </span>
        <span className={`shrink-0 tabular-nums ${bytes > MAX_REASON_BYTES ? 'font-semibold text-red-600' : 'text-slate-400'}`}>
          {bytes}/{MAX_REASON_BYTES} byte
        </span>
      </div>
    </Modal>
  );
}

/**
 * Khối "Hóa đơn điện tử (Blockchain)" trong chi tiết đơn:
 * trạng thái ghi chain, mã giao dịch, mã băm PDF + nút Phát hành / Thử lại / Thu hồi.
 * Tải lại mỗi khi trạng thái đơn đổi (vd: vừa chuyển sang Hoàn thành).
 */
export default function BlockchainPanel({ order }) {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [revoking, setRevoking] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    return Promise.resolve()
      .then(() => ordersApi.blockchain(order.orderId))
      .then((result) => {
        setData(result ?? null);
        setError('');
      })
      .catch((err) => setError(errorMessage(err)))
      .finally(() => setLoading(false));
  }, [order.orderId]);

  useEffect(() => {
    load();
  }, [load, order.status]);

  const issue = async () => {
    setBusy(true);
    try {
      const result = await ordersApi.issueInvoice(order.orderId);
      setData(result);
      if (result?.invoice?.status === 'ISSUED') toast.success(`Đã ghi hóa đơn ${order.orderCode} lên blockchain`);
      else toast.error('Chưa ghi được lên blockchain, xem lỗi bên dưới');
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const revoke = async (reason) => {
    setBusy(true);
    try {
      setData(await ordersApi.revokeInvoice(order.orderId, reason));
      setRevoking(false);
      toast.success(`Đã thu hồi hóa đơn ${order.orderCode}`);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const invoice = data?.invoice;
  const meta = invoice ? CHAIN_STATUS[invoice.status] : null;

  return (
    <section className="mt-4 rounded-xl border border-slate-200 p-4" aria-label="Hóa đơn điện tử trên blockchain">
      <div className="mb-2 flex items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <MaterialIcon className="text-[18px] text-blue-600">token</MaterialIcon>
          Hóa đơn điện tử (Blockchain)
        </h3>
        <div className="flex items-center gap-2">
          {meta ? (
            <Badge tone={meta.tone} dot>
              {meta.label}
            </Badge>
          ) : null}
          {invoice ? (
            // Link tương đối: mở đúng trang xác thực của web đang chạy (dev 5173 hay bản build 4173).
            // (Mã QR in trên PDF thì dùng PUBLIC_VERIFY_URL cố định lúc chốt hóa đơn.)
            <a
              href={`/verify/${invoice.orderCode}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline"
            >
              Trang xác thực
              <MaterialIcon className="text-[14px]">open_in_new</MaterialIcon>
            </a>
          ) : null}
        </div>
      </div>

      {loading && !data ? <p className="py-2 text-sm text-slate-500">Đang tải trạng thái blockchain...</p> : null}
      {error ? (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      ) : null}

      {data && !invoice ? (
        <div className="flex items-center justify-between gap-4 rounded-lg bg-slate-50 px-3.5 py-3 text-sm text-slate-600">
          <span>
            {data.canIssue
              ? 'Đơn đã hoàn thành trước khi có tính năng hóa đơn điện tử, chưa được ghi lên blockchain.'
              : 'Hóa đơn điện tử được tạo và ghi lên blockchain tự động khi đơn chuyển sang “Hoàn thành”.'}
          </span>
          {data.canIssue ? (
            <Button variant="primary" size="sm" icon="publish" disabled={busy} onClick={issue}>
              {busy ? 'Đang ghi...' : 'Phát hành lên chain'}
            </Button>
          ) : null}
        </div>
      ) : null}

      {invoice ? (
        <>
          <dl className="grid grid-cols-2 gap-x-6">
            <div>
              <Row label="Mã băm PDF">
                <HashValue value={invoice.pdfSha256} label="mã băm PDF" />
              </Row>
              <Row label="Mã giao dịch">
                <HashValue value={invoice.txHash} label="mã giao dịch" />
              </Row>
              <Row label="Block">{invoice.blockNumber === null ? null : `#${invoice.blockNumber}`}</Row>
            </div>
            <div>
              <Row label="Ghi lên chain lúc">{formatDateTime(invoice.issuedAt)}</Row>
              <Row label="Contract">
                <HashValue value={data.chain?.contractAddress} label="địa chỉ contract" />
              </Row>
              <Row label="Số lần gửi">{String(invoice.attempts)}</Row>
            </div>
          </dl>

          {invoice.status === 'REVOKED' ? (
            <div className="mt-2 rounded-lg bg-red-50 px-3.5 py-2.5 text-sm text-red-800 ring-1 ring-red-100">
              <b>Đã thu hồi</b> lúc {formatDateTime(invoice.revokedAt)}
              {invoice.revokedBy ? ` bởi ${invoice.revokedBy}` : ''}. Lý do: {invoice.revokeReason}
              {invoice.revokeTxHash ? (
                <span className="mt-1 flex items-center gap-2 text-xs">
                  Giao dịch thu hồi: <HashValue value={invoice.revokeTxHash} label="mã giao dịch thu hồi" />
                </span>
              ) : null}
            </div>
          ) : null}

          {invoice.status === 'PENDING' ? (
            <div className="mt-2 flex items-center justify-between gap-4 rounded-lg bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900 ring-1 ring-amber-100">
              <span className="min-w-0">
                Chưa ghi được lên blockchain. Đơn hàng vẫn hoàn thành bình thường.
                {invoice.lastError ? <span className="mt-0.5 block font-mono text-xs break-words text-amber-800">Lỗi: {invoice.lastError}</span> : null}
              </span>
              <Button variant="primary" size="sm" icon="refresh" disabled={busy} onClick={issue}>
                {busy ? 'Đang ghi...' : 'Thử lại'}
              </Button>
            </div>
          ) : null}

          {data.canRevoke ? (
            <div className="mt-2 flex justify-end">
              <Button variant="danger-ghost" size="sm" icon="block" disabled={busy} onClick={() => setRevoking(true)}>
                Thu hồi hóa đơn
              </Button>
            </div>
          ) : null}
        </>
      ) : null}

      {data && data.chain && !data.chain.configured ? (
        <p className="mt-2 text-xs text-slate-500">Server chưa cấu hình blockchain (INVOICE_CONTRACT_ADDRESS, CHAIN_PRIVATE_KEY trong apps/api/.env).</p>
      ) : null}

      {revoking ? <RevokeDialog orderCode={order.orderCode} busy={busy} onCancel={() => setRevoking(false)} onConfirm={revoke} /> : null}
    </section>
  );
}
