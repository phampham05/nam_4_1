import { useState } from 'react';
import { shortHash } from '../../lib/format.js';
import MaterialIcon from '../MaterialIcon.jsx';

/**
 * Hiển thị mã băm / mã giao dịch dạng rút gọn (font mono), rê chuột xem đủ, bấm để sao chép.
 * full = true -> hiện đầy đủ (xuống dòng khi dài).
 */
export default function HashValue({ value, full = false, label = 'mã' }) {
  const [copied, setCopied] = useState(false);
  if (!value) return <span className="text-slate-400">—</span>;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Trình duyệt chặn clipboard -> bỏ qua, người dùng vẫn bôi đen để chép được
    }
  };

  return (
    <span className="inline-flex max-w-full items-center gap-1 align-middle">
      <code title={value} className={`rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-700 ${full ? 'break-all' : 'whitespace-nowrap'}`}>
        {full ? value : shortHash(value, 10, 8)}
      </code>
      <button
        type="button"
        onClick={copy}
        aria-label={`Sao chép ${label}`}
        title={copied ? 'Đã chép' : `Sao chép ${label}`}
        className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
      >
        <MaterialIcon className="text-[15px]">{copied ? 'check' : 'content_copy'}</MaterialIcon>
      </button>
    </span>
  );
}
