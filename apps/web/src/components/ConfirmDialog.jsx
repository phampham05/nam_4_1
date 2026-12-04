import Modal from './Modal.jsx';

export default function ConfirmDialog({ title, message, confirmLabel = 'Xác nhận', danger = false, busy = false, onConfirm, onCancel }) {
  return (
    <Modal
      title={title}
      size="sm"
      onClose={onCancel}
      footer={
        <>
          <button type="button" className="px-4 py-2 text-sm font-semibold text-slate-500 hover:text-slate-900" onClick={onCancel}>
            Hủy
          </button>
          <button
            type="button"
            disabled={busy}
            className={`rounded-lg px-5 py-2 text-sm font-semibold text-white disabled:opacity-60 ${danger ? 'bg-red-600 hover:bg-red-700' : 'bg-blue-600 hover:bg-blue-700'}`}
            onClick={onConfirm}
          >
            {busy ? 'Đang xử lý...' : confirmLabel}
          </button>
        </>
      }
    >
      <p className="text-sm text-slate-600">{message}</p>
    </Modal>
  );
}
