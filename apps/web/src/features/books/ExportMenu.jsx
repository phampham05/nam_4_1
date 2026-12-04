import { useState } from 'react';
import MaterialIcon from '../../components/MaterialIcon.jsx';
import Button from '../../components/ui/Button.jsx';
import { useClickOutside } from '../../hooks/useClickOutside.js';

const FORMATS = [
  { value: 'xlsx', label: 'Excel (.xlsx)', icon: 'table_view' },
  { value: 'json', label: 'JSON', icon: 'data_object' },
  { value: 'xml', label: 'XML', icon: 'code' },
];

/** Xuất theo bộ lọc hiện tại, hoặc chỉ những sách đang tích chọn */
export default function ExportMenu({ selectedCount, onExport }) {
  const [open, setOpen] = useState(false);
  const ref = useClickOutside(() => setOpen(false), open);

  const choose = (scope, format) => {
    setOpen(false);
    onExport(scope, format);
  };

  const group = (title, scope, disabled) => (
    <div className="py-1">
      <p className="px-2 pt-1 pb-1.5 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">{title}</p>
      {FORMATS.map((f) => (
        <button
          key={`${scope}-${f.value}`}
          type="button"
          disabled={disabled}
          className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-sm text-slate-700 hover:bg-slate-50 disabled:pointer-events-none disabled:text-slate-300"
          onClick={() => choose(scope, f.value)}
        >
          <MaterialIcon className="text-[18px] text-slate-400">{f.icon}</MaterialIcon>
          {f.label}
        </button>
      ))}
    </div>
  );

  return (
    <div className="relative" ref={ref}>
      <Button icon="download" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        Xuất file
      </Button>
      {open ? (
        <div className="absolute right-0 z-30 mt-2 w-64 divide-y divide-slate-100 rounded-xl bg-white p-2 shadow-xl ring-1 ring-slate-900/10">
          {group('Theo bộ lọc hiện tại', 'filter', false)}
          {group(`Sách đã chọn (${selectedCount})`, 'selected', selectedCount === 0)}
        </div>
      ) : null}
    </div>
  );
}
