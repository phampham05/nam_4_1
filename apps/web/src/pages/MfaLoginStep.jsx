import { useEffect, useState } from 'react';
import { useAuth } from '../auth/AuthContext.jsx';
import MaterialIcon from '../components/MaterialIcon.jsx';
import Button from '../components/ui/Button.jsx';
import { inputClass, labelClass } from '../components/ui/styles.js';
import { CodeInput, QrSetupPanel, RecoveryCodesPanel } from '../features/mfa/MfaParts.jsx';
import { errorMessage } from '../lib/errors.js';

/**
 * Bước 2 của đăng nhập (Giai đoạn 6B), hiện sau khi đúng email + mật khẩu:
 * - challenge.mfaRequired     : nhập mã 6 số (hoặc mã dự phòng)
 * - challenge.mfaSetupRequired: ADMIN chưa cài -> quét QR, nhập mã đầu tiên, lưu 10 mã dự phòng rồi mới vào
 * onDone() : đăng nhập xong; onRestart(message): vé hết hạn / bấm quay lại -> về bước mật khẩu
 */
export default function MfaLoginStep({ challenge, onDone, onRestart }) {
  const { verifyMfa, startRequiredMfaSetup, activateRequiredMfa, acceptToken } = useAuth();
  const setupMode = Boolean(challenge.mfaSetupRequired);
  const [setup, setSetup] = useState(null);
  const [useRecovery, setUseRecovery] = useState(false);
  const [code, setCode] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [issued, setIssued] = useState(null); // { token, recoveryCodes } sau khi ADMIN cài xong
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const fail = (err) => {
    if (err.code === 1802) onRestart(errorMessage(err));
    else setError(errorMessage(err));
  };

  // ADMIN chưa cài 2FA: tạo mã QR ngay khi vào bước này
  useEffect(() => {
    if (!setupMode) return;
    let cancelled = false;
    startRequiredMfaSetup(challenge.mfaToken)
      .then((result) => !cancelled && setSetup(result))
      .catch((err) => !cancelled && fail(err));
    return () => {
      cancelled = true;
    };
  }, [setupMode, challenge.mfaToken]);

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      if (setupMode) {
        setIssued(await activateRequiredMfa(challenge.mfaToken, code));
      } else {
        await verifyMfa(challenge.mfaToken, useRecovery ? { recoveryCode: recoveryCode.trim() } : { code });
        onDone();
      }
    } catch (err) {
      fail(err);
      setCode('');
    } finally {
      setBusy(false);
    }
  };

  const enterAfterCodes = async () => {
    setBusy(true);
    try {
      await acceptToken(issued.token);
      onDone();
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  };

  const title = issued ? 'Lưu mã dự phòng' : setupMode ? 'Cài xác thực 2 lớp' : 'Xác thực 2 lớp';
  const subtitle = issued
    ? 'Đã bật xác thực 2 lớp cho tài khoản của bạn.'
    : setupMode
      ? 'Tài khoản ADMIN bắt buộc dùng xác thực 2 lớp. Cài 1 lần, các lần sau chỉ cần nhập mã.'
      : useRecovery
        ? 'Nhập 1 trong 10 mã dự phòng bạn đã lưu khi bật xác thực 2 lớp.'
        : 'Mở ứng dụng Google Authenticator và nhập mã 6 số của PP Bookstore.';

  return (
    <div className="w-full max-w-md">
      <span className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-blue-600 ring-1 ring-blue-100">
        <MaterialIcon fill>{issued ? 'key' : 'shield_lock'}</MaterialIcon>
      </span>
      <h1 className="text-2xl font-bold tracking-tight text-slate-900">{title}</h1>
      <p className="mt-1 mb-6 text-sm text-slate-500">{subtitle}</p>

      {issued ? (
        <RecoveryCodesPanel codes={issued.recoveryCodes} onDone={enterAfterCodes} doneLabel="Đã lưu, vào trang quản trị" />
      ) : (
        <form onSubmit={submit} className="space-y-4">
          {setupMode ? setup ? <QrSetupPanel setup={setup} /> : <p className="text-sm text-slate-500">Đang tạo mã QR...</p> : null}

          {!setupMode && useRecovery ? (
            <label className="block">
              <span className={labelClass}>Mã dự phòng</span>
              <input
                className={`${inputClass} text-center font-mono tracking-widest uppercase`}
                placeholder="XXXXX-XXXXX"
                autoComplete="off"
                required
                autoFocus
                maxLength={20}
                value={recoveryCode}
                onChange={(e) => setRecoveryCode(e.target.value)}
              />
            </label>
          ) : (
            <CodeInput value={code} onChange={setCode} />
          )}

          {error ? (
            <p role="alert" className="flex items-center gap-2 rounded-lg bg-red-50 px-3.5 py-2.5 text-sm text-red-700 ring-1 ring-red-100">
              <MaterialIcon className="text-[18px]">error</MaterialIcon>
              {error}
            </p>
          ) : null}

          <Button
            type="submit"
            variant="primary"
            icon="verified_user"
            className="w-full"
            disabled={busy || (setupMode && !setup) || (useRecovery ? recoveryCode.trim().length < 10 : code.length !== 6)}
          >
            {busy ? 'Đang kiểm tra...' : setupMode ? 'Xác nhận và bật' : 'Xác nhận'}
          </Button>

          <div className="flex items-center justify-between text-sm">
            <button type="button" className="text-slate-500 hover:text-blue-600" onClick={() => onRestart('')}>
              ← Đăng nhập lại
            </button>
            {!setupMode ? (
              <button
                type="button"
                className="font-semibold text-blue-600 hover:underline"
                onClick={() => {
                  setUseRecovery((v) => !v);
                  setError('');
                }}
              >
                {useRecovery ? 'Dùng mã 6 số' : 'Mất điện thoại? Dùng mã dự phòng'}
              </button>
            ) : null}
          </div>
        </form>
      )}
    </div>
  );
}
