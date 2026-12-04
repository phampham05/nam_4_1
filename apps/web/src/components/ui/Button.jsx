import MaterialIcon from '../MaterialIcon.jsx';

const VARIANTS = {
  primary: 'bg-blue-600 text-white shadow-sm shadow-blue-600/25 hover:bg-blue-700 focus-visible:ring-blue-500/40',
  secondary: 'border border-slate-200 bg-white text-slate-700 shadow-xs hover:bg-slate-50 hover:text-slate-900 focus-visible:ring-slate-400/30',
  ghost: 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 focus-visible:ring-slate-400/30',
  danger: 'bg-red-600 text-white shadow-sm shadow-red-600/25 hover:bg-red-700 focus-visible:ring-red-500/40',
  'danger-ghost': 'text-red-600 hover:bg-red-50 focus-visible:ring-red-500/30',
};

const SIZES = {
  sm: 'h-8 gap-1.5 px-3 text-xs',
  md: 'h-10 gap-2 px-4 text-sm',
};

/** Nút dùng chung: variant = primary | secondary | ghost | danger | danger-ghost */
export default function Button({ variant = 'secondary', size = 'md', icon, iconClassName = '', className = '', children, type = 'button', ...props }) {
  return (
    <button
      type={type}
      className={`inline-flex shrink-0 items-center justify-center rounded-lg font-semibold whitespace-nowrap transition outline-none focus-visible:ring-4 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50 ${VARIANTS[variant]} ${SIZES[size]} ${className}`}
      {...props}
    >
      {icon ? <MaterialIcon className={`text-[18px] ${iconClassName}`}>{icon}</MaterialIcon> : null}
      {children}
    </button>
  );
}

/** Nút chỉ có icon (bắt buộc có label để trình đọc màn hình đọc được) */
export function IconButton({ icon, label, tone = 'default', className = '', ...props }) {
  const tones = {
    default: 'text-slate-500 hover:bg-slate-100 hover:text-slate-900',
    blue: 'text-slate-500 hover:bg-blue-50 hover:text-blue-600',
    red: 'text-slate-500 hover:bg-red-50 hover:text-red-600',
  };
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      className={`inline-flex h-8 w-8 items-center justify-center rounded-lg transition outline-none focus-visible:ring-4 focus-visible:ring-blue-500/20 disabled:opacity-40 ${tones[tone]} ${className}`}
      {...props}
    >
      <MaterialIcon className="text-[18px]">{icon}</MaterialIcon>
    </button>
  );
}
