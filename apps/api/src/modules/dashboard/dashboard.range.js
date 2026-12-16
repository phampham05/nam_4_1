/**
 * Tính khoảng thời gian + dựng chuỗi số liệu cho biểu đồ doanh thu (hàm thuần, dễ unit test).
 * DB lưu giờ UTC, cửa hàng ở Việt Nam (UTC+7) -> "1 ngày" tính theo giờ Việt Nam.
 */

export const VN_OFFSET_MINUTES = 7 * 60;
export const RANGES = Object.freeze({
  '7d': { unit: 'day', count: 7 },
  '30d': { unit: 'day', count: 30 },
  '12m': { unit: 'month', count: 12 },
});

const pad = (n) => String(n).padStart(2, '0');

/** Giờ Việt Nam của 1 thời điểm, biểu diễn bằng Date "giả UTC" để dùng getUTC*() */
const toVn = (date) => new Date(date.getTime() + VN_OFFSET_MINUTES * 60_000);
const fromVn = (vnDate) => new Date(vnDate.getTime() - VN_OFFSET_MINUTES * 60_000);

/**
 * @returns {{ from: Date, keys: string[], labels: string[], unit: 'day'|'month' }}
 *  from: thời điểm bắt đầu (UTC) để lọc trong SQL; keys: '2026-12-04' hoặc '2026-12'
 */
export function buildRange(range, now = new Date()) {
  const { unit, count } = RANGES[range] ?? RANGES['30d'];
  const vnNow = toVn(now);
  const keys = [];
  const labels = [];
  let vnStart;

  if (unit === 'day') {
    vnStart = new Date(Date.UTC(vnNow.getUTCFullYear(), vnNow.getUTCMonth(), vnNow.getUTCDate() - (count - 1)));
    for (let i = 0; i < count; i += 1) {
      const d = new Date(vnStart.getTime() + i * 86_400_000);
      keys.push(`${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`);
      labels.push(`${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}`);
    }
  } else {
    vnStart = new Date(Date.UTC(vnNow.getUTCFullYear(), vnNow.getUTCMonth() - (count - 1), 1));
    for (let i = 0; i < count; i += 1) {
      const d = new Date(Date.UTC(vnStart.getUTCFullYear(), vnStart.getUTCMonth() + i, 1));
      keys.push(`${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`);
      labels.push(`T${d.getUTCMonth() + 1}/${String(d.getUTCFullYear()).slice(2)}`);
    }
  }
  return { from: fromVn(vnStart), keys, labels, unit };
}

/** Ghép số liệu từ DB vào đủ các mốc (ngày/tháng không có đơn -> 0) */
export function fillSeries({ keys, labels }, rows) {
  const byKey = new Map(rows.map((r) => [r.period, r]));
  return keys.map((key, i) => ({
    period: key,
    label: labels[i],
    revenue: Number(byKey.get(key)?.revenue ?? 0),
    orders: Number(byKey.get(key)?.orders ?? 0),
  }));
}
