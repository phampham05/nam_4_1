import Modal from '../../components/Modal.jsx';
import { SHORTCUTS } from '../../lib/shortcuts.js';

export default function ShortcutHelp({ onClose }) {
  return (
    <Modal title="Phím tắt" description="Thao tác nhanh trên trang quản lý sách" icon="keyboard" size="sm" onClose={onClose}>
      <ul className="divide-y divide-slate-100">
        {SHORTCUTS.map((s) => (
          <li key={s.action} className="flex items-center justify-between gap-4 py-2.5 text-sm">
            <span className="text-slate-600">{s.description}</span>
            <kbd className="shrink-0 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-sans text-xs font-semibold text-slate-700 shadow-xs">{s.keys}</kbd>
          </li>
        ))}
      </ul>
      <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">
        "Sách đang chọn" là các sách đã tích chọn, hoặc dòng đang được tô sáng (bấm vào dòng hoặc dùng ↑ ↓).
      </p>
    </Modal>
  );
}
