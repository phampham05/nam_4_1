import { describe, expect, it } from 'vitest';
import { buildRange, fillSeries } from '../../src/modules/dashboard/dashboard.range.js';

describe('Khoảng thời gian Dashboard (unit)', () => {
  // 01:30 sáng 05/12 giờ Việt Nam = 18:30 ngày 04/12 giờ UTC
  const now = new Date('2026-12-04T18:30:00Z');

  it('7 ngày: tính theo NGÀY VIỆT NAM, bắt đầu 00:00 giờ VN (= 17:00 UTC hôm trước)', () => {
    const range = buildRange('7d', now);
    expect(range.keys).toEqual(['2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05']);
    expect(range.labels[0]).toBe('29/11');
    expect(range.from.toISOString()).toBe('2026-11-28T17:00:00.000Z');
  });

  it('12 tháng: từ tháng 1 đến tháng 12, qua năm đúng', () => {
    const range = buildRange('12m', now);
    expect(range.keys).toHaveLength(12);
    expect(range.keys[0]).toBe('2026-01');
    expect(range.keys[11]).toBe('2026-12');
    expect(range.labels[11]).toBe('T12/26');
    expect(buildRange('12m', new Date('2026-03-10T00:00:00Z')).keys[0]).toBe('2025-04');
  });

  it('Giá trị lạ -> mặc định 30 ngày', () => {
    expect(buildRange('abc', now).keys).toHaveLength(30);
  });

  it('Ghép số liệu: ngày không có đơn = 0, số dạng chuỗi từ MySQL đổi sang số', () => {
    const series = fillSeries(buildRange('7d', now), [{ period: '2026-12-04', revenue: '150000.00', orders: 2 }]);
    expect(series).toHaveLength(7);
    expect(series[5]).toEqual({ period: '2026-12-04', label: '04/12', revenue: 150000, orders: 2 });
    expect(series[0].revenue).toBe(0);
  });
});
