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

  // ----- Xác thực (JWT) -----
  JWT_SECRET: z
    .string()
    .min(64, 'JWT_SECRET phải dài ít nhất 64 ký tự (tạo bằng: openssl rand -hex 64)'),
  JWT_ISSUER: z.string().default('np-bookstore'),
  ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().positive().default(900), // 15 phút
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(7),
  // Số request tối đa / 15 phút / IP cho các API đăng nhập, đăng ký
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(20),

  // ----- Upload file -----
  // Thư mục lưu ảnh upload (tính từ thư mục apps/api)
  UPLOAD_DIR: z.string().default('uploads'),
  // Địa chỉ public của API, dùng để tạo link ảnh. Bỏ trống -> http://localhost:<PORT>
  PUBLIC_BASE_URL: z.string().url().optional(),

  // ----- Thanh toán chuyển khoản VietQR (miễn phí) -----
  // Mã ngân hàng theo danh sách của VietQR (vd: 970436 = Vietcombank, 970418 = BIDV, 970422 = MB)
  VIETQR_BANK_ID: z.string().trim().regex(/^\d{6}$/, 'VIETQR_BANK_ID phải là mã BIN 6 số').default('970436'),
  VIETQR_BANK_NAME: z.string().trim().min(1).default('Vietcombank'),
  // Không khai báo -> dùng tài khoản GIẢ để demo. Điền tài khoản thật trong .env ở máy bạn (không đưa lên git)
  VIETQR_ACCOUNT_NUMBER: z.string().trim().regex(/^\d{6,20}$/, 'VIETQR_ACCOUNT_NUMBER chỉ gồm 6-20 chữ số').default('0000000000'),
  VIETQR_ACCOUNT_NAME: z.string().trim().min(1).default('NP BOOKSTORE DEMO'),
  // Mã QR hết hạn sau bao nhiêu phút (giống bản Java: 15 phút). Hết hạn -> mở lại đơn sẽ tạo mã mới.
  PAYMENT_SESSION_MINUTES: z.coerce.number().int().min(1).max(1440).default(15),

  // ----- Trợ lý AI chạy trên máy bằng Ollama (miễn phí, dữ liệu không gửi ra ngoài) -----
  OLLAMA_URL: z.string().url().default('http://localhost:11434'),
  OLLAMA_MODEL: z.string().trim().min(1).default('qwen3:4b'),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const details = parsed.error.issues
    .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
    .join('\n');
  console.error(`❌ Cấu hình môi trường không hợp lệ:\n${details}`);
  process.exit(1);
}

export const env = {
  ...parsed.data,
  PUBLIC_BASE_URL: (parsed.data.PUBLIC_BASE_URL ?? `http://localhost:${parsed.data.PORT}`).replace(/\/+$/, ''),
};

/** Thư mục gốc của API (apps/api) */
export const API_ROOT = path.resolve(currentDir, '..', '..');
/** Thư mục chứa file upload, vd: apps/api/uploads */
export const UPLOAD_ROOT = path.resolve(API_ROOT, env.UPLOAD_DIR);
export const isProduction = env.NODE_ENV === 'production';
/** Đang chạy bằng Vitest (dùng để nới giới hạn rate limit khi test) */
export const isTest = env.NODE_ENV === 'test' || Boolean(process.env.VITEST);
