export function formatCurrency(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '0 ₫';
  return `${Number(value).toLocaleString('vi-VN')} ₫`;
}

export function formatDateTime(value) {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString('vi-VN');
}

/** Nhãn tình trạng kho (giống bookstore-admin cũ) */
export function stockMeta(stock) {
  if (!stock) return { label: 'Hết hàng', wrap: 'bg-red-50 text-red-600 border-red-100', dot: 'bg-red-600' };
  if (stock < 10) return { label: 'Sắp hết', wrap: 'bg-amber-50 text-amber-600 border-amber-100', dot: 'bg-amber-500' };
  return { label: 'Còn hàng', wrap: 'bg-blue-50 text-blue-600 border-blue-100', dot: 'bg-blue-600' };
}
