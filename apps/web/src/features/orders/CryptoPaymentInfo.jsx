import MaterialIcon from '../../components/MaterialIcon.jsx';
import Badge from '../../components/ui/Badge.jsx';
import Button from '../../components/ui/Button.jsx';
import { formatCurrency, formatDateTime } from '../../lib/format.js';
import { CRYPTO_STATUS, metaOf } from './orderMeta.js';

function TxRow({ label, hash }) {
  if (!hash) return null;
  return (
    <p className="flex gap-2">
      <span className="w-28 shrink-0 text-slate-500">{label}</span>
      <span className="min-w-0 font-mono text-xs break-all text-slate-700">{hash}</span>
    </p>
  );
}

/**
 * Thông tin thanh toán ETH của 1 đơn (trang khách + chi tiết đơn của admin).
 * Chain Anvil chạy trên máy nên không có trang Etherscan: hiện mã giao dịch để đối chiếu bằng `cast tx <hash>`.
 * onSync (chỉ admin): đọc lại contract, làm lại giải ngân / hoàn tiền bị lỗi.
 */
export default function CryptoPaymentInfo({ crypto, onSync, syncing = false }) {
  if (!crypto) return null;
  const meta = metaOf(CRYPTO_STATUS, crypto.status);
  return (
    <div className="space-y-1.5 text-sm">
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 font-semibold text-slate-900">
          <MaterialIcon className="text-[18px] text-violet-600">account_balance_wallet</MaterialIcon>
          Thanh toán ETH (smart contract)
        </p>
        <Badge tone={meta.tone} dot>
          {meta.label}
        </Badge>
      </div>
      <p className="flex gap-2">
        <span className="w-28 shrink-0 text-slate-500">Số tiền</span>
        <span>
          <b>{crypto.amountEth} ETH</b> <span className="text-slate-500">(1 ETH = {formatCurrency(crypto.ethVndRate)})</span>
        </span>
      </p>
      {crypto.payer ? (
        <p className="flex gap-2">
          <span className="w-28 shrink-0 text-slate-500">Ví khách</span>
          <span className="font-mono text-xs break-all">{crypto.payer}</span>
        </p>
      ) : null}
      {crypto.paidAt ? (
        <p className="flex gap-2">
          <span className="w-28 shrink-0 text-slate-500">Trả lúc</span>
          <span>{formatDateTime(crypto.paidAt)}</span>
        </p>
      ) : null}
      <TxRow label="Giao dịch trả" hash={crypto.payTxHash} />
      <TxRow label="Giải ngân" hash={crypto.releaseTxHash} />
      <TxRow label="Hoàn tiền" hash={crypto.refundTxHash} />
      {crypto.refundReason ? (
        <p className="flex gap-2">
          <span className="w-28 shrink-0 text-slate-500">Lý do hoàn</span>
          <span>{crypto.refundReason}</span>
        </p>
      ) : null}
      {crypto.lastError ? (
        <p role="alert" className="flex items-center gap-1.5 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800 ring-1 ring-amber-200">
          <MaterialIcon className="text-[16px]">warning</MaterialIcon>
          Lần ghi blockchain gần nhất bị lỗi: {crypto.lastError}
        </p>
      ) : null}
      {onSync ? (
        <div className="pt-1">
          <Button size="sm" icon="sync" disabled={syncing} onClick={onSync}>
            {syncing ? 'Đang đồng bộ...' : 'Đồng bộ với contract'}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
