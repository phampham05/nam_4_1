import { useState } from 'react';
import MaterialIcon from '../../components/MaterialIcon.jsx';
import Button from '../../components/ui/Button.jsx';
import { inputClass, labelClass } from '../../components/ui/styles.js';

/** Ô nhập mã 6 số: bàn phím số trên điện thoại, tự điền từ ứng dụng (autocomplete one-time-code) */
export function CodeInput({ value, onChange, label = 'Mã 6 số trong ứng dụng xác thực', autoFocus = true }) {
  return (
    <label className="block">
      <span className={labelClass}>{label}</span>
      <input
        className={`${inputClass} text-center font-mono text-xl tracking-[0.5em]`}
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]{6}"
        maxLength={6}
        placeholder="••••••"
        required
        autoFocus={autoFocus}
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 6))}
      />
    </label>
  );
}

/** Khóa bí mật chia nhóm 4 ký tự cho dễ nhập tay */
const groupSecret = (secret) => secret.match(/.{1,4}/g)?.join(' ') ?? secret;

/** Bước quét QR: ảnh QR + khóa để nhập tay nếu không quét được */
export function QrSetupPanel({ setup }) {
  return (
    <div className="space-y-3">
      <ol className="list-decimal space-y-1 pl-5 text-sm text-slate-600">
        <li>Cài ứng dụng Google Authenticator (hoặc Microsoft Authenticator) trên điện thoại.</li>
        <li>Chọn “Thêm mã” → “Quét mã QR” và quét hình bên dưới.</li>
        <li>Nhập mã 6 số ứng dụng hiện ra để xác nhận.</li>
      </ol>
      <div className="flex items-center gap-4 rounded-xl border border-slate-200 bg-slate-50 p-3">
        <img src={setup.qrDataUrl} alt="Mã QR cài xác thực 2 lớp" width={160} height={160} className="rounded-lg bg-white p-1 ring-1 ring-slate-200" />
        <div className="min-w-0 text-xs text-slate-500">
          <p className="mb-1 font-semibold text-slate-700">Không quét được? Nhập khóa này:</p>
          <code className="block font-mono text-sm break-words text-slate-900" data-testid="mfa-secret">
            {groupSecret(setup.secret)}
          </code>
          <p className="mt-1">Loại: theo thời gian (TOTP), 6 chữ số, 30 giây.</p>
        </div>
      </div>
    </div>
  );
}

/** 10 mã dự phòng: chỉ hiện 1 lần, cho sao chép / tải về */
export function RecoveryCodesPanel({ codes, onDone, doneLabel = 'Tôi đã lưu các mã này' }) {
  const [copied, setCopied] = useState(false);
  const text = codes.join('\n');

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  const download = () => {
    const url = URL.createObjectURL(new Blob([`PP Bookstore - mã dự phòng xác thực 2 lớp\n\n${text}\n`], { type: 'text/plain' }));
    const link = Object.assign(document.createElement('a'), { href: url, download: 'pp-bookstore-ma-du-phong.txt' });
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <p className="flex gap-2 rounded-lg bg-amber-50 px-3.5 py-2.5 text-sm text-amber-800 ring-1 ring-amber-100">
        <MaterialIcon className="text-[18px]">warning</MaterialIcon>
        <span>
          Lưu 10 mã dự phòng ở nơi an toàn. Mỗi mã dùng được <b>1 lần</b> khi bạn mất điện thoại. Các mã này chỉ hiện <b>lần này</b>.
        </span>
      </p>
      <ul aria-label="Mã dự phòng" className="grid grid-cols-2 gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 font-mono text-sm text-slate-900">
        {codes.map((code) => (
          <li key={code} className="rounded-md bg-white px-2 py-1 text-center ring-1 ring-slate-200">
            {code}
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button icon={copied ? 'check' : 'content_copy'} size="sm" onClick={copy}>
          {copied ? 'Đã sao chép' : 'Sao chép'}
        </Button>
        <Button icon="download" size="sm" onClick={download}>
          Tải file .txt
        </Button>
        {onDone ? (
          <Button variant="primary" icon="task_alt" size="sm" className="ml-auto" onClick={onDone}>
            {doneLabel}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
