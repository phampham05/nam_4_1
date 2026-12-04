import MaterialIcon from './MaterialIcon.jsx';

export const PAGE_SIZES = [10, 20, 50, 100];

function pageNumbers(current, total) {
  const start = Math.max(Math.min(current - 2, total - 5), 0);
  const end = Math.min(start + 5, total);
  return Array.from({ length: Math.max(end - start, 0) }, (_, i) => start + i);
}

/** Phân trang phía server: page bắt đầu từ 0 (giống API) */
export default function Pagination({ page, size, totalElements, totalPages, onPageChange, onSizeChange }) {
  const from = totalElements ? page * size + 1 : 0;
  const to = Math.min((page + 1) * size, totalElements);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/50 px-6 py-4">
      <div className="flex items-center gap-3 text-xs font-bold tracking-tighter text-slate-500 uppercase">
        <span>
          Hiển thị {from}–{to} / {totalElements}
        </span>
        <label className="flex items-center gap-1 normal-case">
          <span>Mỗi trang</span>
          <select
            aria-label="Số dòng mỗi trang"
            className="rounded border border-slate-200 bg-white px-1 py-0.5 font-semibold text-slate-700"
            value={size}
            onChange={(e) => onSizeChange(Number(e.target.value))}
          >
            {PAGE_SIZES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="flex items-center gap-1">
        <button type="button" aria-label="Trang trước" className="rounded p-1 text-slate-500 hover:bg-white disabled:opacity-30" disabled={page <= 0} onClick={() => onPageChange(page - 1)}>
          <MaterialIcon className="text-[20px]">chevron_left</MaterialIcon>
        </button>
        {pageNumbers(page, totalPages).map((n) => (
          <button
            key={n}
            type="button"
            aria-current={n === page ? 'page' : undefined}
            className={`flex h-8 w-8 items-center justify-center rounded text-xs font-bold ${n === page ? 'bg-blue-600 text-white' : 'text-slate-500 hover:bg-white'}`}
            onClick={() => onPageChange(n)}
          >
            {n + 1}
          </button>
        ))}
        <button type="button" aria-label="Trang sau" className="rounded p-1 text-slate-500 hover:bg-white disabled:opacity-30" disabled={page + 1 >= totalPages} onClick={() => onPageChange(page + 1)}>
          <MaterialIcon className="text-[20px]">chevron_right</MaterialIcon>
        </button>
      </div>
    </div>
  );
}
