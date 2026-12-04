export function formatCurrency(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '0 ₫';
  return `${Number(value).toLocaleString('vi-VN')} ₫`;
}

/** Rút gọn số tiền lớn cho thẻ thống kê: 1.250.000 -> "1,25 tr ₫" */
export function formatCompactCurrency(value) {
  const n = Number(value) || 0;
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toLocaleString('vi-VN', { maximumFractionDigits: 2 })} tỷ ₫`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toLocaleString('vi-VN', { maximumFractionDigits: 2 })} tr ₫`;
  return formatCurrency(n);
}

export function formatDateTime(value) {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString('vi-VN');
}

/** Tình trạng kho: hết hàng (0) / sắp hết (1-9) / còn hàng (>= 10) */
export function stockMeta(stock) {
  if (!stock) return { label: 'Hết hàng', tone: 'red' };
  if (stock < 10) return { label: 'Sắp hết', tone: 'amber' };
  return { label: 'Còn hàng', tone: 'green' };
}

/** Chữ cái đầu để làm avatar: "Nguyễn Văn An" -> "NA" */
export function initials(nameOrEmail) {
  const words = String(nameOrEmail ?? '?').split(/[\s@._-]+/).filter(Boolean);
  const letters = words.length > 1 ? words[0][0] + words[words.length - 1][0] : (words[0] ?? '?').slice(0, 2);
  return letters.toUpperCase();
}
