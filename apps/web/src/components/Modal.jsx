import MaterialIcon from './MaterialIcon.jsx';

const WIDTHS = { sm: 'max-w-md', md: 'max-w-2xl', lg: 'max-w-4xl', xl: 'max-w-6xl' };

/** Hộp thoại dùng chung. Đóng bằng nút X, bấm nền tối, hoặc phím Esc (xử lý ở trang). */
export default function Modal({ title, size = 'md', onClose, children, footer }) {
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/40 p-4 pt-16">
      <button type="button" aria-label="Đóng" className="fixed inset-0 cursor-default" onClick={onClose} tabIndex={-1} />
      <div role="dialog" aria-modal="true" aria-label={title} className={`relative w-full ${WIDTHS[size]} rounded-xl bg-white shadow-2xl`}>
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <h2 className="text-lg font-bold text-slate-900">{title}</h2>
          <button type="button" aria-label="Đóng hộp thoại" className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700" onClick={onClose}>
            <MaterialIcon>close</MaterialIcon>
          </button>
        </div>
        <div className="px-6 py-5">{children}</div>
        {footer ? <div className="flex justify-end gap-3 border-t border-slate-100 px-6 py-4">{footer}</div> : null}
      </div>
    </div>
  );
}
