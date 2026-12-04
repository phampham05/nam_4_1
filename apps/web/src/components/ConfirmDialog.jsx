import MaterialIcon from './MaterialIcon.jsx';
import Button from './ui/Button.jsx';

/** Hộp thoại xác nhận thao tác (xóa, khôi phục...) */
export default function ConfirmDialog({ title, message, confirmLabel = 'Xác nhận', danger = false, busy = false, onConfirm, onCancel }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button type="button" aria-label="Đóng" tabIndex={-1} className="fixed inset-0 cursor-default bg-slate-900/40 backdrop-blur-[2px]" onClick={onCancel} />
      <div role="dialog" aria-modal="true" aria-label={title} className="relative w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl ring-1 ring-slate-900/5">
        <div className="flex gap-4">
          <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${danger ? 'bg-red-50 text-red-600' : 'bg-blue-50 text-blue-600'}`}>
            <MaterialIcon className="text-[22px]">{danger ? 'delete' : 'help'}</MaterialIcon>
          </span>
          <div>
            <h2 className="text-base font-semibold text-slate-900">{title}</h2>
            <p className="mt-1 text-sm text-slate-500">{message}</p>
          </div>
        </div>
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="secondary" onClick={onCancel}>
            Hủy
          </Button>
          <Button variant={danger ? 'danger' : 'primary'} disabled={busy} onClick={onConfirm}>
            {busy ? 'Đang xử lý...' : confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
