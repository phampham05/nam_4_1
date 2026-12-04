import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const API_TARGET = process.env.API_TARGET ?? 'http://localhost:8080';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    proxy: {
      /**
       * Trình duyệt gọi /api/... (cùng origin với trang web, không bị CORS),
       * Vite chuyển tiếp sang API http://localhost:8080/... (bỏ tiền tố /api).
       * Cookie refresh token có Path=/auth -> đổi thành /api/auth để trình duyệt gửi kèm đúng chỗ.
       */
      '/api': {
        target: API_TARGET,
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ''),
        cookiePathRewrite: { '/auth': '/api/auth' },
      },
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./tests/setup.js'],
    css: false,
  },
});
