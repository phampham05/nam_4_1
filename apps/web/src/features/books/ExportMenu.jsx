import { useState } from 'react';
import MaterialIcon from '../../components/MaterialIcon.jsx';

const FORMATS = [
  { value: 'xlsx', label: 'Excel (.xlsx)' },
  { value: 'json', label: 'JSON' },
  { value: 'xml', label: 'XML' },
];

/** Xuất theo bộ lọc hiện tại, hoặc chỉ những sách đang tích chọn */
export default function ExportMenu({ selectedCount, onExport }) {
  const [open, setOpen] = useState(false);

  const choose = (scope, format) => {
    setOpen(false);
    onExport(scope, format);
  };

  return (
    <div className="relative">
      <button type="button" aria-expanded={open} className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-600 hover:text-blue-600" onClick={() => setOpen((o) => !o)}>
        <MaterialIcon className="text-lg">download</MaterialIcon>
        Xuất file
      </button>
      {open ? (
        <div className="absolute right-0 z-30 mt-2 w-64 rounded-lg border border-slate-100 bg-white p-2 shadow-xl">
          <p className="px-2 py-1 text-[10px] font-bold tracking-widest text-slate-400 uppercase">Theo bộ lọc hiện tại</p>
          {FORMATS.map((f) => (
            <button key={`all-${f.value}`} type="button" className="block w-full rounded px-2 py-1.5 text-left text-sm text-slate-700 hover:bg-slate-50" onClick={() => choose('filter', f.value)}>
              {f.label}
            </button>
          ))}
          <p className="mt-2 px-2 py-1 text-[10px] font-bold tracking-widest text-slate-400 uppercase">Sách đã chọn ({selectedCount})</p>
          {FORMATS.map((f) => (
            <button key={`sel-${f.value}`} type="button" disabled={selectedCount === 0} className="block w-full rounded px-2 py-1.5 text-left text-sm text-slate-700 hover:bg-slate-50 disabled:text-slate-300" onClick={() => choose('selected', f.value)}>
              {f.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
