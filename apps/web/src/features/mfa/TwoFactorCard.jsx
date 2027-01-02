import { useCallback, useEffect, useState } from 'react';
import MaterialIcon from '../../components/MaterialIcon.jsx';
import { useToast } from '../../components/Toast.jsx';
import Button from '../../components/ui/Button.jsx';
import Card from '../../components/ui/Card.jsx';
import { inputClass, labelClass } from '../../components/ui/styles.js';
import { errorMessage } from '../../lib/errors.js';
import { formatDateTime } from '../../lib/format.js';
import { mfaApi } from './mfaApi.js';
import { CodeInput, QrSetupPanel, RecoveryCodesPanel } from './MfaParts.jsx';

/**
 * Thẻ "Xác thực 2 lớp" (Giai đoạn 6B) - trang Tài khoản (khách) và trang Bảo mật (quản trị).
 * Trạng thái: idle -> setup (quét QR + nhập mã) -> codes (hiện 10 mã dự phòng) -> idle
 *             idle (đã bật) -> regen (tạo lại mã dự phòng) | disable (tắt, cần mật khẩu + mã)
 */
export default function TwoFactorCard({ className = '' }) {
  const toast = useToast();
  const [status, setStatus] = useState(null);
  const [mode, setMode] = useState('idle');
  const [setup, setSetup] = useState(null);
  const [codes, setCodes] = useState([]);
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setStatus(await mfaApi.status());
    } catch (err) {
      setError(errorMessage(err));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const reset = (next = 'idle') => {
    setMode(next);
    setCode('');
    setPassword('');
    setError('');
  };

  const run = async (work) => {
    setBusy(true);
    setError('');
    try {
      await work();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const startSetup = () =>
    run(async () => {
      setSetup(await mfaApi.setup());
      reset('setup');
    });

  const confirmSetup = (event) => {
    event.preventDefault();
    run(async () => {
      const result = await mfaApi.enable(code);
      setCodes(result.recoveryCodes);
      setSetup(null);
      reset('codes');
      toast.success('Đã bật xác thực 2 lớp');
    });
  };

  const regenerate = (event) => {
    event.preventDefault();
    run(async () => {
      const result = await mfaApi.regenerateCodes(code);
      setCodes(result.recoveryCodes);
      reset('codes');
      toast.success('Đã tạo 10 mã dự phòng mới, mã cũ hết hiệu lực');
    });
  };

  const disable = (event) => {
    event.preventDefault();
    run(async () => {
      await mfaApi.disable({ password, code });
      reset('idle');
      await load();
      toast.success('Đã tắt xác thực 2 lớp');
    });
  };

  const finishCodes = async () => {
    setCodes([]);
    reset('idle');
    await load();
  };

  return (
    <Card className={`p-6 ${className}`}>
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
            <MaterialIcon className="text-[22px] text-blue-600">shield_lock</MaterialIcon>
            Xác thực 2 lớp
          </h2>
          <p className="text-sm text-slate-500">Đăng nhập cần thêm mã 6 số từ Google Authenticator trên điện thoại.</p>
        </div>
        {status ? (
          <span
            className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ${
              status.enabled ? 'bg-emerald-50 text-emerald-700 ring-emerald-100' : 'bg-slate-100 text-slate-600 ring-slate-200'
            }`}
          >
            {status.enabled ? 'Đang bật' : 'Chưa bật'}
          </span>
        ) : null}
      </div>

      {!status && !error ? <p className="text-sm text-slate-500">Đang tải...</p> : null}

      {status && mode === 'idle' && !status.enabled ? (
        <div className="space-y-3">
          {status.required ? (
            <p className="text-sm text-amber-700">Tài khoản ADMIN bắt buộc bật xác thực 2 lớp.</p>
          ) : (
            <p className="text-sm text-slate-600">Nên bật để kẻ gian không đăng nhập được dù biết mật khẩu của bạn.</p>
          )}
          <Button variant="primary" icon="qr_code_2" disabled={busy} onClick={startSetup}>
            Bật xác thực 2 lớp
          </Button>
        </div>
      ) : null}

      {mode === 'setup' && setup ? (
        <form onSubmit={confirmSetup} className="space-y-4">
          <QrSetupPanel setup={setup} />
          <CodeInput value={code} onChange={setCode} />
          <div className="flex gap-2">
            <Button type="submit" variant="primary" icon="verified_user" disabled={busy || code.length !== 6}>
              Xác nhận và bật
            </Button>
            <Button variant="ghost" onClick={() => reset('idle')}>
              Hủy
            </Button>
          </div>
        </form>
      ) : null}

      {mode === 'codes' ? <RecoveryCodesPanel codes={codes} onDone={finishCodes} /> : null}

      {status?.enabled && mode === 'idle' ? (
        <div className="space-y-3 text-sm text-slate-600">
          <p>
            Bật từ: <b className="text-slate-900">{formatDateTime(status.enabledAt)}</b>
          </p>
          <p>
            Mã dự phòng còn lại: <b className={status.recoveryCodesLeft <= 2 ? 'text-red-600' : 'text-slate-900'}>{status.recoveryCodesLeft}/10</b>
          </p>
          <div className="flex flex-wrap gap-2 pt-1">
            <Button icon="autorenew" onClick={() => reset('regen')}>
              Tạo lại mã dự phòng
            </Button>
            {status.required ? (
              <span className="self-center text-xs text-slate-500">ADMIN bắt buộc dùng 2 lớp, không thể tắt.</span>
            ) : (
              <Button variant="danger-ghost" icon="gpp_bad" onClick={() => reset('disable')}>
                Tắt xác thực 2 lớp
              </Button>
            )}
          </div>
        </div>
      ) : null}

      {mode === 'regen' ? (
        <form onSubmit={regenerate} className="space-y-4">
          <p className="text-sm text-slate-600">Nhập mã 6 số hiện tại để tạo 10 mã dự phòng mới. Các mã cũ sẽ hết hiệu lực.</p>
          <CodeInput value={code} onChange={setCode} />
          <div className="flex gap-2">
            <Button type="submit" variant="primary" icon="autorenew" disabled={busy || code.length !== 6}>
              Tạo mã mới
            </Button>
            <Button variant="ghost" onClick={() => reset('idle')}>
              Hủy
            </Button>
          </div>
        </form>
      ) : null}

      {mode === 'disable' ? (
        <form onSubmit={disable} className="space-y-4">
          <label className="block">
            <span className={labelClass}>Mật khẩu hiện tại</span>
            <input className={inputClass} type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          <CodeInput value={code} onChange={setCode} autoFocus={false} />
          <div className="flex gap-2">
            <Button type="submit" variant="danger" icon="gpp_bad" disabled={busy || code.length !== 6 || !password}>
              Tắt xác thực 2 lớp
            </Button>
            <Button variant="ghost" onClick={() => reset('idle')}>
              Hủy
            </Button>
          </div>
        </form>
      ) : null}

      {error ? (
        <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      ) : null}
    </Card>
  );
}
