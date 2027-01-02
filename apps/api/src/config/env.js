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
  // Giai đoạn 6D: API (HTTP thường) chỉ nghe trên máy này, trình duyệt đi qua HTTPS của Vite.
  // Đặt 0.0.0.0 nếu thật sự cần máy khác truy cập trực tiếp.
  HOST: z.string().trim().min(1).default('127.0.0.1'),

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
  // Điền tài khoản thật trong .env ở máy bạn
  VIETQR_ACCOUNT_NUMBER: z.string().trim().regex(/^\d{6,20}$/, 'VIETQR_ACCOUNT_NUMBER chỉ gồm 6-20 chữ số').default('0000000000'),
  VIETQR_ACCOUNT_NAME: z.string().trim().min(1).default('PP BOOKSTORE DEMO'),
  // Mã QR hết hạn sau bao nhiêu phút (15 phút). Hết hạn -> mở lại đơn sẽ tạo mã mới.
  PAYMENT_SESSION_MINUTES: z.coerce.number().int().min(1).max(1440).default(15),

  // ----- Tự xác nhận chuyển khoản qua webhook SePay -----
  // Cách SePay xác thực khi gọi webhook: hmac (khuyên dùng, chữ ký HMAC-SHA256) hoặc apikey
  SEPAY_WEBHOOK_AUTH: z.enum(['hmac', 'apikey']).default('hmac'),
  // Secret Key (hmac) hoặc API Key (apikey) - copy từ trang tạo webhook của SePay. Bỏ trống -> tắt webhook.
  SEPAY_WEBHOOK_SECRET: z.string().trim().optional().or(z.literal('').transform(() => undefined)),
  // Chữ ký HMAC chỉ hợp lệ trong khoảng này (giây) -> chống gửi lại request cũ (replay attack)
  SEPAY_TIMESTAMP_TOLERANCE_SECONDS: z.coerce.number().int().min(30).max(3600).default(300),

  // ----- Trợ lý AI chạy trên máy bằng Ollama (miễn phí, dữ liệu không gửi ra ngoài) -----
  OLLAMA_URL: z.string().url().default('http://localhost:11434'),
  OLLAMA_MODEL: z.string().trim().min(1).default('qwen3:4b'),

  // ----- Xác thực 2 lớp (2FA TOTP) -----
  // Khóa mã hóa khóa bí mật 2FA trong DB. Bỏ trống -> sinh từ JWT_SECRET (đổi JWT_SECRET thì 2FA cũ hết dùng được).
  MFA_ENCRYPTION_KEY: z
    .string()
    .trim()
    .min(32, 'MFA_ENCRYPTION_KEY phải dài ít nhất 32 ký tự (tạo bằng: openssl rand -hex 32)')
    .optional()
    .or(z.literal('').transform(() => undefined)),
  // Tên hiển thị trong ứng dụng Google Authenticator
  MFA_ISSUER: z.string().trim().min(1).max(40).default('PP Bookstore'),
  // ----- Sao lưu mã hóa (Giai đoạn 6C): npm run backup / backup:verify / backup:restore -----
  // Thư mục chứa file .enc (tương đối so với thư mục gốc dự án). Mặc định: <dự án>/backups
  BACKUP_DIR: z.string().trim().default('backups'),
  // Số bản sao lưu định kỳ giữ lại, bản cũ hơn tự xóa
  BACKUP_KEEP: z.coerce.number().int().min(1).max(100).default(7),
  // Tên container MySQL trong docker-compose.yml (mysqldump / mysql chạy bên trong container)
  DB_CONTAINER: z.string().trim().min(1).default('np-mysql'),
  // ----- Blockchain: hóa đơn điện tử (chain Anvil trong Docker, `npm run chain:up`) -----
  CHAIN_RPC_URL: z.string().url().default('http://127.0.0.1:8545'),
  CHAIN_ID: z.coerce.number().int().positive().default(31337),
  // Địa chỉ contract InvoiceRegistry (in ra khi chạy `npm run chain:deploy`). Bỏ trống -> tắt ghi blockchain.
  INVOICE_CONTRACT_ADDRESS: z
    .string()
    .trim()
    .regex(/^0x[0-9a-fA-F]{40}$/, 'INVOICE_CONTRACT_ADDRESS phải có dạng 0x + 40 ký tự hex')
    .optional()
    .or(z.literal('').transform(() => undefined)),
  // Khóa riêng của ví cửa hàng (chủ contract). Bỏ trống -> tắt ghi blockchain.
  CHAIN_PRIVATE_KEY: z
    .string()
    .trim()
    .regex(/^0x[0-9a-fA-F]{64}$/, 'CHAIN_PRIVATE_KEY phải có dạng 0x + 64 ký tự hex')
    .optional()
    .or(z.literal('').transform(() => undefined)),
  // ----- Thanh toán ETH qua MetaMask -----
  // Địa chỉ contract OrderPayment (in ra khi chạy `npm run chain:deploy:payment`). Bỏ trống -> tắt thanh toán ETH.
  PAYMENT_CONTRACT_ADDRESS: z
    .string()
    .trim()
    .regex(/^0x[0-9a-fA-F]{40}$/, 'PAYMENT_CONTRACT_ADDRESS phải có dạng 0x + 40 ký tự hex')
    .optional()
    .or(z.literal('').transform(() => undefined)),
  // Địa chỉ RPC mà MetaMask TRÊN TRÌNH DUYỆT dùng để thêm mạng chain cục bộ (khác CHAIN_RPC_URL của server nếu cần)
  CHAIN_PUBLIC_RPC_URL: z.string().url().default('http://127.0.0.1:8545'),
  // Thời gian chờ tối đa mỗi lần gọi blockchain (ms)
  CHAIN_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60000).default(10000),
  // Địa chỉ trang web công khai, dùng để tạo mã QR xác thực trên hóa đơn: <PUBLIC_VERIFY_URL>/verify/<mã đơn>
  PUBLIC_VERIFY_URL: z.string().url().default('http://localhost:5173'),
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
  PUBLIC_VERIFY_URL: parsed.data.PUBLIC_VERIFY_URL.replace(/\/+$/, ''),
};

/** Thư mục gốc của API (apps/api) */
export const API_ROOT = path.resolve(currentDir, '..', '..');
/** Thư mục chứa file upload, vd: apps/api/uploads */
export const UPLOAD_ROOT = path.resolve(API_ROOT, env.UPLOAD_DIR);
export const isProduction = env.NODE_ENV === 'production';
/** Đang chạy bằng Vitest (dùng để nới giới hạn rate limit khi test) */
export const isTest = env.NODE_ENV === 'test' || Boolean(process.env.VITEST);
