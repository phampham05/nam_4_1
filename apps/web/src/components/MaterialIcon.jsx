/** Icon Material Symbols (giống bookstore-admin cũ) */
export default function MaterialIcon({ children, className = '', fill = false }) {
  return (
    <span
      aria-hidden="true"
      className={`material-symbols-outlined ${className}`}
      style={fill ? { fontVariationSettings: "'FILL' 1" } : undefined}
    >
      {children}
    </span>
  );
}
