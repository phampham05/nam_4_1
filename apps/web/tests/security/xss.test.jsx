import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import viteConfig from '../../vite.config.js';
import { ToastProvider } from '../../src/components/Toast.jsx';
import BookDetailPage from '../../src/features/shop/BookDetailPage.jsx';
import { shopApi } from '../../src/features/shop/shopApi.js';

/**
 * Giai đoạn 6E - Chống XSS ở giao diện (OWASP A03:2021).
 * Dữ liệu do người dùng nhập (tên sách, mô tả, đánh giá, phản hồi) chứa mã độc vẫn chỉ hiện ra dạng CHỮ:
 * React tự escape khi render, dự án không dùng dangerouslySetInnerHTML / eval.
 * Lớp phòng thủ thứ 2: Content-Security-Policy chặn chạy script lạ kể cả khi bị chèn được.
 */
vi.mock('../../src/auth/AuthContext.jsx', () => ({ useAuth: () => ({ status: 'anonymous', user: null, hasPermission: () => false }) }));
vi.mock('../../src/features/shop/CartContext.jsx', () => ({ useCart: () => ({ cart: { items: [] }, refresh: vi.fn(), setCart: vi.fn() }) }));
vi.mock('../../src/features/shop/shopApi.js', () => ({
  shopApi: Object.fromEntries(['books', 'categories', 'book', 'reviews', 'myReviewStatus', 'addToCart', 'placeOrder', 'myOrder', 'paymentSession', 'cancelOrder', 'invoice', 'cart'].map((k) => [k, vi.fn()])),
}));

const XSS = [
  '<script>window.__xss = 1</script>',
  '<img src=x onerror="window.__xss=2">',
  '<svg onload="window.__xss=3"></svg>',
  '"><iframe src="javascript:window.__xss=4"></iframe>',
];

describe('Bảo mật: XSS ở giao diện', () => {
  beforeEach(() => {
    delete window.__xss;
    shopApi.book.mockResolvedValue({
      id: 'b1',
      title: XSS[0],
      author: XSS[1],
      category: 'Thiếu nhi',
      price: 10000,
      rating: 0,
      stock: 1,
      image: null,
      description: XSS.join('\n'),
    });
    shopApi.reviews.mockResolvedValue({
      summary: { average: 5, count: 1 },
      reviews: [{ id: 'r1', reviewerName: XSS[2], rating: 5, content: XSS[3], adminReply: XSS[1], verifiedPurchase: true, createdAt: '2027-01-02T00:00:00Z' }],
    });
  });

  it('Tên sách, tác giả, mô tả, đánh giá chứa mã độc -> hiện dạng chữ, không tạo thẻ script / img / svg / iframe', async () => {
    const { container } = render(
      <MemoryRouter initialEntries={['/books/b1']}>
        <ToastProvider>
          <Routes>
            <Route path="/books/:id" element={<BookDetailPage />} />
          </Routes>
        </ToastProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByRole('heading', { name: XSS[0] })).toBeInTheDocument(); // chữ "<script>..." hiện nguyên văn
    expect(await screen.findByText(XSS[3])).toBeInTheDocument();

    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('iframe')).toBeNull();
    expect(container.querySelector('svg[onload]')).toBeNull();
    expect(container.querySelector('img[onerror]')).toBeNull();
    expect(container.innerHTML).toContain('&lt;script&gt;');
    expect(window.__xss).toBeUndefined();
  });

  it('Mã nguồn web không dùng dangerouslySetInnerHTML, innerHTML, eval, new Function', () => {
    const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../src');
    const offenders = [];
    const walk = (dir) =>
      fs.readdirSync(dir, { withFileTypes: true }).forEach((entry) => {
        const file = path.join(dir, entry.name);
        if (entry.isDirectory()) return walk(file);
        if (!/\.(jsx?|tsx?)$/.test(entry.name)) return;
        const text = fs.readFileSync(file, 'utf8');
        if (/dangerouslySetInnerHTML|\.innerHTML\s*=|\beval\s*\(|new Function\s*\(/.test(text)) offenders.push(path.relative(root, file));
      });
    walk(root);
    expect(offenders).toEqual([]);
  });

  it('CSP của bản build chặt: không cho script inline / eval, cấm plugin, cấm nhúng trang (clickjacking)', () => {
    const headers = viteConfig.preview.headers;
    const csp = Object.fromEntries(
      headers['Content-Security-Policy'].split(';').map((part) => {
        const [name, ...values] = part.trim().split(/\s+/);
        return [name, values];
      }),
    );
    expect(csp['default-src']).toEqual(["'self'"]);
    expect(csp['script-src']).not.toContain("'unsafe-inline'");
    expect(csp['script-src']).not.toContain("'unsafe-eval'");
    expect(csp['object-src']).toEqual(["'none'"]);
    expect(csp['frame-ancestors']).toEqual(["'none'"]);
    expect(csp['base-uri']).toEqual(["'self'"]);
    expect(headers['X-Frame-Options']).toBe('DENY');
    expect(headers['X-Content-Type-Options']).toBe('nosniff');
  });
});
