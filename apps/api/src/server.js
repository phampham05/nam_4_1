import { createApp } from './app.js';
import { checkDatabaseConnection, closeDatabase } from './config/database.js';
import { env } from './config/env.js';

async function main() {
  await checkDatabaseConnection();
  console.log(`✅ Đã kết nối MySQL ${env.DB_HOST}:${env.DB_PORT}/${env.DB_NAME}`);

  const server = createApp().listen(env.PORT, env.HOST, () => {
    console.log(`🚀 API:     http://${env.HOST}:${env.PORT}/health (chỉ nghe trên ${env.HOST})`);
    console.log(`📘 Swagger: http://localhost:${env.PORT}/api/docs`);
  });

  // Tắt server an toàn khi bấm Ctrl+C
  let shuttingDown = false;
  const shutdown = (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`\n${signal} -> đang tắt server...`);

    // Đóng các kết nối keep-alive của trình duyệt để server tắt ngay
    server.closeAllConnections();
    server.close(() => {
      closeDatabase().finally(() => process.exit(0));
    });
    // Phòng trường hợp bị treo: buộc thoát sau 3 giây
    setTimeout(() => process.exit(0), 3000).unref();
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch((err) => {
  console.error('❌ Không khởi động được server:', err);
  process.exit(1);
});
