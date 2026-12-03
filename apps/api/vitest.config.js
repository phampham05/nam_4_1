import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    // Integration test dùng chung 1 database -> chạy tuần tự cho an toàn
    fileParallelism: false,
    testTimeout: 15000,
  },
});
