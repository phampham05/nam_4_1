import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import swaggerUi from 'swagger-ui-express';
import { env, isProduction } from './config/env.js';
import { openApiSpec } from './docs/openapi.js';
import { errorHandler, notFoundHandler } from './middlewares/error-handler.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { healthRouter } from './modules/health/health.routes.js';
import { permissionRouter, roleRouter } from './modules/roles/role.routes.js';
import { userRouter } from './modules/users/user.routes.js';

/**
 * Tạo ứng dụng Express. Tách riêng khỏi server.js để test
 * có thể gọi API mà không cần mở cổng mạng thật.
 */
export function createApp() {
  const app = express();

  app.disable('x-powered-by'); // không lộ thông tin "Express"

  // Header bảo mật. Tắt CSP ở dev để trang Swagger UI hiển thị được.
  app.use(helmet({ contentSecurityPolicy: isProduction ? undefined : false }));

  // CORS: chỉ cho phép các origin khai báo trong .env (credentials: cho phép gửi cookie)
  const origins = env.CORS_ORIGINS.split(',').map((o) => o.trim()).filter(Boolean);
  app.use(
    cors({
      origin: origins,
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    }),
  );

  // Giới hạn kích thước body để chống gửi dữ liệu quá lớn
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  // ----- Routes -----
  app.use('/health', healthRouter);
  app.use('/auth', authRouter);
  app.use('/users', userRouter);
  app.use('/roles', roleRouter);
  app.use('/permissions', permissionRouter);

  if (!isProduction) {
    app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openApiSpec));
  }

  // ----- Xử lý lỗi (luôn đặt cuối cùng) -----
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
