import { authDocs } from '../modules/auth/auth.docs.js';
import { bookDocs } from '../modules/books/book.docs.js';
import { cartDocs } from '../modules/cart/cart.docs.js';
import { healthDocs } from '../modules/health/health.routes.js';
import { mfaDocs } from '../modules/mfa/mfa.docs.js';
import { invoiceDocs } from '../modules/invoices/invoice.docs.js';
import { orderDocs } from '../modules/orders/order.docs.js';
import { paymentDocs } from '../modules/payments/payment.docs.js';
import { reviewDocs } from '../modules/reviews/review.docs.js';
import { settingsDocs } from '../modules/settings/settings.docs.js';
import { dashboardDocs } from '../modules/dashboard/dashboard.docs.js';
import { roleDocs } from '../modules/roles/role.docs.js';
import { userDocs } from '../modules/users/user.docs.js';

/**
 * Tài liệu OpenAPI (Swagger). Mỗi module tự khai báo phần docs của mình
 * rồi gộp vào đây -> tài liệu luôn nằm cạnh code, dễ bảo trì.
 */
export const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'PP Bookstore API',
    version: '1.0.0',
    description:
      'REST API website bán sách PP (Node.js + Express).\n\n' +
      'Cách thử API cần đăng nhập: gọi POST /auth/token, copy giá trị result.token, ' +
      'bấm nút "Authorize" và dán token vào.',
  },
  servers: [{ url: '/' }],
  components: {
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
    },
  },
  paths: {
    ...healthDocs,
    ...authDocs,
    ...userDocs,
    ...mfaDocs,
    ...roleDocs,
    ...bookDocs,
    ...cartDocs,
    ...orderDocs,
    ...paymentDocs,
    ...invoiceDocs,
    ...reviewDocs,
    ...settingsDocs,
    ...dashboardDocs,
  },
};
