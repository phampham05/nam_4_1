import MaterialIcon from './MaterialIcon.jsx';

const WIDTHS = { sm: 'max-w-md', md: 'max-w-2xl', lg: 'max-w-4xl', xl: 'max-w-6xl' };

/** Hộp thoại dùng chung. Đóng bằng nút X, bấm nền tối, hoặc phím Esc (xử lý ở trang). */
export default function Modal({ title, description, icon, size = 'md', onClose, children, footer }) {
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto p-4 pt-16">
      <button type="button" aria-label="Đóng" tabIndex={-1} className="fixed inset-0 cursor-default bg-slate-900/40 backdrop-blur-[2px]" onClick={onClose} />
      <div role="dialog" aria-modal="true" aria-label={title} className={`relative w-full ${WIDTHS[size]} overflow-hidden rounded-2xl bg-white shadow-2xl ring-1 ring-slate-900/5`}>
        <div className="flex items-start gap-3 border-b border-slate-100 px-6 py-4">
          {icon ? (
            <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <MaterialIcon className="text-[20px]">{icon}</MaterialIcon>
            </span>
          ) : null}
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-semibold text-slate-900">{title}</h2>
            {description ? <p className="mt-0.5 text-sm text-slate-500">{description}</p> : null}
          </div>
          <button type="button" aria-label="Đóng hộp thoại" className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700" onClick={onClose}>
            <MaterialIcon className="text-[20px]">close</MaterialIcon>
          </button>
        </div>
        <div className="thin-scroll max-h-[70vh] overflow-y-auto px-6 py-5">{children}</div>
        {footer ? <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 bg-slate-50/60 px-6 py-3.5">{footer}</div> : null}
      </div>
    </div>
  );
}
