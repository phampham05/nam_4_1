import { useState } from 'react';
import MaterialIcon from '../../components/MaterialIcon.jsx';

/** Nút "Cột" mở danh sách checkbox để ẩn/hiện cột */
export default function ColumnToggle({ columns, visible, onToggle, onReset }) {
  const [open, setOpen] = useState(false);

  return (
    <div className="relative">
      <button
        type="button"
        aria-expanded={open}
        className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-600 hover:text-blue-600"
        onClick={() => setOpen((o) => !o)}
      >
        <MaterialIcon className="text-lg">view_column</MaterialIcon>
        Cột
      </button>
      {open ? (
        <div className="absolute right-0 z-30 mt-2 w-56 rounded-lg border border-slate-100 bg-white p-2 shadow-xl">
          {columns.map((column) => (
            <label key={column.key} className="flex items-center gap-2 rounded px-2 py-1.5 text-sm text-slate-700 hover:bg-slate-50">
              <input type="checkbox" checked={Boolean(visible[column.key])} disabled={column.alwaysVisible} onChange={() => onToggle(column.key)} />
              {column.label}
            </label>
          ))}
          <button type="button" className="mt-1 w-full rounded px-2 py-1.5 text-left text-xs font-semibold text-blue-600 hover:bg-blue-50" onClick={onReset}>
            Khôi phục mặc định
          </button>
        </div>
      ) : null}
    </div>
  );
}
