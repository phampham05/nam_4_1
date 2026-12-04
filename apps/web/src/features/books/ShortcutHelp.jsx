import Modal from '../../components/Modal.jsx';
import { SHORTCUTS } from '../../lib/shortcuts.js';

export default function ShortcutHelp({ onClose }) {
  return (
    <Modal title="Phím tắt" size="sm" onClose={onClose}>
      <table className="w-full text-sm">
        <tbody>
          {SHORTCUTS.map((s) => (
            <tr key={s.action} className="border-b border-slate-50 last:border-none">
              <td className="py-2 pr-4">
                <kbd className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-xs text-slate-700">{s.keys}</kbd>
              </td>
              <td className="py-2 text-slate-600">{s.description}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-3 text-xs text-slate-400">"Sách đang chọn": các sách đã tích chọn, hoặc dòng đang được tô sáng.</p>
    </Modal>
  );
}
