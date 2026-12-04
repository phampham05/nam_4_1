import MaterialIcon from '../MaterialIcon.jsx';

const TONES = {
  blue: 'bg-blue-50 text-blue-600',
  amber: 'bg-amber-50 text-amber-600',
  red: 'bg-red-50 text-red-600',
  green: 'bg-emerald-50 text-emerald-600',
};

/** Thẻ số liệu nhanh ở đầu trang */
export default function StatCard({ icon, label, value, hint, tone = 'blue', loading = false }) {
  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium text-slate-500">{label}</p>
          {loading ? (
            <div className="mt-2 h-8 w-20 animate-pulse rounded-md bg-slate-100" />
          ) : (
            <p className="mt-1 truncate text-2xl font-bold tracking-tight text-slate-900">{value}</p>
          )}
        </div>
        <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${TONES[tone]}`}>
          <MaterialIcon className="text-[22px]">{icon}</MaterialIcon>
        </span>
      </div>
      {hint ? <p className="mt-3 text-xs text-slate-500">{hint}</p> : null}
    </div>
  );
}
