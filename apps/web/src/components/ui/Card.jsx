export default function Card({ className = '', children }) {
  return <div className={`rounded-2xl border border-slate-200/80 bg-white shadow-xs ${className}`}>{children}</div>;
}
