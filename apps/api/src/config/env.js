import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

// ES Modules không có sẵn __dirname -> tự tính từ import.meta.url
const currentDir = path.dirname(fileURLToPath(import.meta.url));

// 1. apps/api/.env (cấu hình riêng của API)
dotenv.config({ path: path.resolve(currentDir, '..', '..', '.env'), quiet: true });
// 2. web-project/.env (DB_USER, DB_PASSWORD... dùng chung với docker-compose)
//    dotenv KHÔNG ghi đè biến đã có, nên file ở bước 1 được ưu tiên.
dotenv.config({ path: path.resolve(currentDir, '..', '..', '..', '..', '.env'), quiet: true });

/**
 * Kiểm tra biến môi trường ngay khi khởi động (fail fast):
 * thiếu hoặc sai biến bắt buộc -> app dừng luôn với thông báo rõ ràng.
 */
const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(8080),

  DB_HOST: z.string().default('127.0.0.1'),
  DB_PORT: z.coerce.number().int().positive().default(3307),
  DB_NAME: z.string().default('bookstore1'),
  DB_USER: z.string().min(1, 'Thiếu DB_USER'),
  DB_PASSWORD: z.string().min(1, 'Thiếu DB_PASSWORD'),

  // Danh sách origin được phép gọi API, cách nhau bằng dấu phẩy
  CORS_ORIGINS: z.string().default('http://localhost:5173'),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const details = parsed.error.issues
    .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
    .join('\n');
  console.error(`❌ Cấu hình môi trường không hợp lệ:\n${details}`);
  process.exit(1);
}

export const env = parsed.data;
export const isProduction = env.NODE_ENV === 'production';
