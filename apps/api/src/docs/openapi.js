import { healthDocs } from '../modules/health/health.routes.js';

/**
 * Tài liệu OpenAPI (Swagger). Mỗi module tự khai báo phần docs của mình
 * rồi gộp vào đây -> tài liệu luôn nằm cạnh code, dễ bảo trì.
 */
export const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'N&P Bookstore API',
    version: '1.0.0',
    description: 'REST API website bán sách N&P (Node.js + Express)',
  },
  servers: [{ url: '/' }],
  components: {
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
    },
  },
  paths: {
    ...healthDocs,
  },
};
