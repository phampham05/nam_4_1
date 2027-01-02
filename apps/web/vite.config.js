import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// 127.0.0.1 (không dùng "localhost"): API chỉ nghe IPv4 loopback (Giai đoạn 6D)
const API_TARGET = process.env.API_TARGET ?? 'http://127.0.0.1:8080';

/**
 * HTTPS cục bộ (Giai đoạn 6D): có certs/localhost.crt + .key (tạo bằng `npm run https:certs`) thì chạy https,
 * chưa có thì vẫn chạy http như cũ. Đặt HTTPS=0 để tạm tắt.
 */
const CERT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'certs');
function loadHttps() {
  if (process.env.HTTPS === '0' || process.env.VITEST) return undefined;
  const key = path.join(CERT_DIR, 'localhost.key');
  const cert = path.join(CERT_DIR, 'localhost.crt');
  if (!fs.existsSync(key) || !fs.existsSync(cert)) return undefined;
  return { key: fs.readFileSync(key), cert: fs.readFileSync(cert), minVersion: 'TLSv1.2' };
}
const https = loadHttps();
const wsScheme = https ? 'wss' : 'ws';

/**
 * Content Security Policy (Giai đoạn 6 - web an toàn): trình duyệt CHỈ chạy mã / tải tài nguyên từ nguồn cho phép,
 * nên kể cả khi bị chèn được <script> (XSS) thì mã độc cũng không chạy và không gửi dữ liệu ra ngoài được.
 * - dev (npm run dev): nới 'unsafe-inline' vì Vite + React Refresh chèn script/style trực tiếp vào trang, cần WebSocket để tải lại nóng.
 * - bản build (npm run preview:web ở thư mục gốc): chính sách CHẶT, không có 'unsafe-inline'.
 */
function contentSecurityPolicy({ dev }) {
  return [
    "default-src 'self'",
    // 'wasm-unsafe-eval': cho phép chạy WebAssembly (lõi OCR Tesseract), KHÔNG cho eval() JavaScript
    `script-src 'self' 'wasm-unsafe-eval'${dev ? " 'unsafe-inline'" : ''}`,
    "worker-src 'self'", // worker OCR tự host ở /tesseract
    `style-src 'self'${dev ? " 'unsafe-inline'" : ''}`,
    // Ảnh bìa có thể là link https bên ngoài, ảnh upload từ API, mã QR VietQR
    "img-src 'self' data: blob: https: http://localhost:8080",
    "font-src 'self' data:", // font + icon tự host qua npm
    // API đi qua proxy /api (cùng origin); mô hình tiếng Việt của OCR tải từ jsDelivr;
    // data: -> lõi Tesseract (*.wasm.js) chứa sẵn file WebAssembly dạng data URI và tự fetch nó
    `connect-src 'self' data: https://cdn.jsdelivr.net${dev ? ` ${wsScheme}://localhost:5173 ${wsScheme}://127.0.0.1:5173` : ''}`,
    "object-src 'none'",
    "frame-src 'self' blob:", // xem hóa đơn PDF
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'", // chống clickjacking: không cho trang khác nhúng trang này
  ].join('; ');
}

const securityHeaders = (dev) => ({
  'Content-Security-Policy': contentSecurityPolicy({ dev }),
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
});

const proxy = {
  /**
   * Trình duyệt gọi /api/... (cùng origin với trang web, không bị CORS),
   * Vite chuyển tiếp sang API http://localhost:8080/... (bỏ tiền tố /api).
   * Cookie refresh token có Path=/auth -> đổi thành /api/auth để trình duyệt gửi kèm đúng chỗ.
   */
  '/api': {
    target: API_TARGET,
    changeOrigin: true,
    rewrite: (path) => path.replace(/^\/api/, ''),
    // 2 phiên: khách (np_refresh, path /auth) và quản trị (np_admin_refresh, path /auth/admin)
    cookiePathRewrite: { '/auth': '/api/auth', '/auth/admin': '/api/auth/admin' },
    // Gửi X-Forwarded-Proto: https (+ For/Host) cho API -> API biết trình duyệt dùng https, đặt cookie Secure
    xfwd: true,
  },
};

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    strictPort: true, // cổng bận thì báo lỗi, không tự nhảy sang cổng khác (chứng chỉ + CSP gắn với 5173)
    https,
    headers: securityHeaders(true),
    proxy,
  },
  preview: {
    port: 4173,
    https,
    headers: securityHeaders(false),
    proxy,
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./tests/setup.js'],
    css: false,
  },
});
