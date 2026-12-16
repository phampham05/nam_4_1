import { pool } from '../../config/database.js';
import { getSettings } from '../settings/settings.service.js';
import { buildRange, fillSeries } from './dashboard.range.js';
import * as dashboardRepo from './dashboard.repository.js';

/** Ngưỡng "sắp hết hàng": giống thẻ thống kê ở trang Sách (còn dưới 10 cuốn) */
export const LOW_STOCK_THRESHOLD = 10;

/**
 * Toàn bộ số liệu Dashboard trong 1 lần gọi.
 * Cài đặt cửa hàng quyết định có hiện cảnh báo hết hàng (stockAlert) và đánh giá mới (newReview) hay không.
 */
export async function getDashboard(range) {
  const period = buildRange(range);
  const settings = await getSettings();

  const [revenueRows, ordersInRange, top, lowStock, todos] = await Promise.all([
    dashboardRepo.revenueSeries(pool, period),
    dashboardRepo.countOrdersSince(pool, period.from),
    dashboardRepo.topBooks(pool, { from: period.from, limit: 5 }),
    settings.stockAlert ? dashboardRepo.lowStockBooks(pool, { threshold: LOW_STOCK_THRESHOLD, limit: 8 }) : [],
    dashboardRepo.todoCounts(pool),
  ]);

  const series = fillSeries(period, revenueRows);
  return {
    range,
    revenue: {
      total: series.reduce((sum, p) => sum + p.revenue, 0),
      paidOrders: series.reduce((sum, p) => sum + p.orders, 0),
      ordersInRange,
      series,
    },
    topBooks: top.map((row) => ({
      bookId: row.book_id,
      title: row.title,
      image: row.image,
      sold: Number(row.sold),
      revenue: Number(row.revenue),
      stock: row.stock,
      deleted: Boolean(row.deleted_at),
    })),
    lowStock: {
      enabled: settings.stockAlert,
      threshold: LOW_STOCK_THRESHOLD,
      items: lowStock.map((row) => ({ bookId: row.id, title: row.title, image: row.image, stock: Number(row.stock) })),
    },
    todos: {
      ...todos,
      // Tắt "Thông báo đánh giá mới" trong Cài đặt -> không hiện mục này
      newReviews: settings.newReview ? todos.newReviews : null,
    },
  };
}
