import MaterialIcon from './MaterialIcon.jsx';

export const PAGE_SIZES = [10, 20, 50, 100];

function pageNumbers(current, total) {
  const start = Math.max(Math.min(current - 2, total - 5), 0);
  const end = Math.min(start + 5, total);
  return Array.from({ length: Math.max(end - start, 0) }, (_, i) => start + i);
}

const navButton = 'flex h-8 min-w-8 items-center justify-center rounded-lg px-2 text-sm font-medium transition disabled:pointer-events-none disabled:opacity-40';

/** Phân trang phía server: page bắt đầu từ 0 (giống API) */
export default function Pagination({ page, size, totalElements, totalPages, onPageChange, onSizeChange, unit = 'sách' }) {
  const from = totalElements ? page * size + 1 : 0;
  const to = Math.min((page + 1) * size, totalElements);

  return (
    <div className="flex items-center justify-between gap-3 border-t border-slate-100 px-6 py-3">
      <div className="flex items-center gap-4 text-sm text-slate-500">
        <span>
          Hiển thị <b className="font-semibold text-slate-700">{from}–{to}</b> trong <b className="font-semibold text-slate-700">{totalElements}</b> {unit}
        </span>
        <label className="flex items-center gap-2">
          <span>Mỗi trang</span>
          <select aria-label="Số dòng mỗi trang" className="rounded-lg border border-slate-200 bg-white py-1 pr-7 pl-2 text-sm text-slate-700" value={size} onChange={(e) => onSizeChange(Number(e.target.value))}>
            {PAGE_SIZES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="flex items-center gap-1">
        <button type="button" aria-label="Trang trước" className={`${navButton} text-slate-600 hover:bg-slate-100`} disabled={page <= 0} onClick={() => onPageChange(page - 1)}>
          <MaterialIcon className="text-[20px]">chevron_left</MaterialIcon>
        </button>
        {pageNumbers(page, totalPages).map((n) => (
          <button
            key={n}
            type="button"
            aria-current={n === page ? 'page' : undefined}
            className={`${navButton} ${n === page ? 'bg-blue-600 text-white shadow-sm shadow-blue-600/25' : 'text-slate-600 hover:bg-slate-100'}`}
            onClick={() => onPageChange(n)}
          >
            {n + 1}
          </button>
        ))}
        <button type="button" aria-label="Trang sau" className={`${navButton} text-slate-600 hover:bg-slate-100`} disabled={page + 1 >= totalPages} onClick={() => onPageChange(page + 1)}>
          <MaterialIcon className="text-[20px]">chevron_right</MaterialIcon>
        </button>
      </div>
    </div>
  );
}
