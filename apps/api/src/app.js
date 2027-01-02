import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import swaggerUi from 'swagger-ui-express';
import { env, isProduction, UPLOAD_ROOT } from './config/env.js';
import { openApiSpec } from './docs/openapi.js';
import { errorHandler, notFoundHandler } from './middlewares/error-handler.js';
import { aiRouter } from './modules/ai/ai.routes.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { bookRouter } from './modules/books/book.routes.js';
import { cartRouter } from './modules/cart/cart.routes.js';
import { dashboardRouter } from './modules/dashboard/dashboard.routes.js';
import { healthRouter } from './modules/health/health.routes.js';
import { invoiceRouter } from './modules/invoices/invoice.routes.js';
import { orderRouter } from './modules/orders/order.routes.js';
import { paymentRouter } from './modules/payments/payment.routes.js';
import { bookReviewRouter, reviewAdminRouter } from './modules/reviews/review.routes.js';
import { permissionRouter, roleRouter } from './modules/roles/role.routes.js';
import { settingsRouter } from './modules/settings/settings.routes.js';
import { userRouter } from './modules/users/user.routes.js';

/**
 * Tạo ứng dụng Express. Tách riêng khỏi server.js để test
 * có thể gọi API mà không cần mở cổng mạng thật.
 */
export function createApp() {
  const app = express();

  app.disable('x-powered-by'); // không lộ thông tin "Express"

  // Giai đoạn 6D: API chạy sau proxy Vite (https://localhost:5173) hoặc Cloudflare Tunnel, cả 2 nối tới từ máy này.
  // Chỉ tin header X-Forwarded-* khi kết nối đến từ loopback -> req.secure / req.ip đúng với trình duyệt,
  // máy khác trong mạng không giả được header này.
  app.set('trust proxy', 'loopback');

  // Header bảo mật. Tắt CSP ở dev để trang Swagger UI hiển thị được.
  // HSTS chỉ bật ở production (6D): ở dev, API trả về qua https://localhost:5173, nếu gửi HSTS thì Chrome
  // sẽ ép MỌI trang localhost (kể cả dự án khác) phải dùng https trong 1 năm.
  app.use(helmet({ contentSecurityPolicy: isProduction ? undefined : false, strictTransportSecurity: isProduction ? undefined : false }));

  // CORS: chỉ cho phép các origin khai báo trong .env (credentials: cho phép gửi cookie)
  const origins = env.CORS_ORIGINS.split(',').map((o) => o.trim()).filter(Boolean);
  app.use(
    cors({
      origin: origins,
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    }),
  );

  // Giới hạn kích thước body để chống gửi dữ liệu quá lớn.
  // Webhook SePay: giữ lại body GỐC (req.rawBody) để kiểm tra chữ ký HMAC (ký trên đúng từng byte gửi tới).
  app.use(
    express.json({
      limit: '1mb',
      verify: (req, _res, buf) => {
        if (req.originalUrl.startsWith('/payments/sepay/')) req.rawBody = Buffer.from(buf);
      },
    }),
  );
  app.use(cookieParser());

  // ----- Routes -----
  app.use('/health', healthRouter);
  app.use('/auth', authRouter);
  app.use('/users', userRouter);
  app.use('/roles', roleRouter);
  app.use('/permissions', permissionRouter);
  app.use('/books/:bookId/reviews', bookReviewRouter); // đặt trước /books
  app.use('/books', bookRouter);
  app.use('/cart', cartRouter);
  app.use('/orders', orderRouter);
  app.use('/payments', paymentRouter); // webhook SePay + đối chiếu giao dịch (Giai đoạn 7B)
  app.use('/invoices', invoiceRouter); // xác thực hóa đơn công khai (blockchain)
  app.use('/reviews/admin', reviewAdminRouter);
  app.use('/ai', aiRouter);
  app.use('/settings', settingsRouter);
  app.use('/dashboard', dashboardRouter);

  // Ảnh upload (apps/api/uploads). Cho phép trang web ở cổng khác (vd: 5173) hiển thị ảnh.
  app.use(
    '/uploads',
    (req, res, next) => {
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      next();
    },
    express.static(UPLOAD_ROOT, { index: false, dotfiles: 'deny', maxAge: '7d' }),
  );

  if (!isProduction) {
    app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openApiSpec));
  }

  // ----- Xử lý lỗi (luôn đặt cuối cùng) -----
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
