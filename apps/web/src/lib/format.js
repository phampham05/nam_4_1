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

/** "22/04/2026 10:07" theo giờ máy người dùng (API trả về giờ UTC dạng ISO) */
export function formatDateTime(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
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

/** Rút gọn mã băm / địa chỉ ví để hiển thị: 0x5FbDB2315678afec... -> "0x5FbD…0aa3" */
export function shortHash(value, head = 6, tail = 4) {
  if (!value) return '';
  const text = String(value);
  return text.length <= head + tail + 1 ? text : `${text.slice(0, head)}…${text.slice(-tail)}`;
}
