import { useState } from 'react';
import MaterialIcon from '../../components/MaterialIcon.jsx';
import Button from '../../components/ui/Button.jsx';
import { useClickOutside } from '../../hooks/useClickOutside.js';

/** Nút "Cột" mở danh sách checkbox để ẩn/hiện cột */
export default function ColumnToggle({ columns, visible, onToggle, onReset }) {
  const [open, setOpen] = useState(false);
  const ref = useClickOutside(() => setOpen(false), open);

  return (
    <div className="relative" ref={ref}>
      <Button icon="view_column" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        Cột
      </Button>
      {open ? (
        <div className="absolute right-0 z-30 mt-2 w-60 rounded-xl bg-white p-2 shadow-xl ring-1 ring-slate-900/10">
          <p className="px-2 pt-1 pb-2 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">Hiển thị cột</p>
          {columns.map((column) => (
            <label key={column.key} className={`flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm ${column.alwaysVisible ? 'text-slate-400' : 'cursor-pointer text-slate-700 hover:bg-slate-50'}`}>
              <input type="checkbox" className="h-4 w-4 accent-blue-600" checked={Boolean(visible[column.key])} disabled={column.alwaysVisible} onChange={() => onToggle(column.key)} />
              {column.label}
            </label>
          ))}
          <div className="mt-1 border-t border-slate-100 pt-1">
            <button type="button" className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm font-medium text-blue-600 hover:bg-blue-50" onClick={onReset}>
              <MaterialIcon className="text-[18px]">restart_alt</MaterialIcon>
              Khôi phục mặc định
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
