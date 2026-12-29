/**
 * Giả lập SePay gửi webhook "có tiền vào" tới API trên máy (không cần tài khoản SePay / Internet).
 * Ký request ĐÚNG như SePay (HMAC-SHA256 hoặc API Key theo .env) -> kiểm tra được toàn bộ luồng tự xác nhận.
 *
 * Cách dùng (ở thư mục gốc web-project, API đang chạy):
 *   npm run sepay:simulate -- DH-B9688D6A 231000
 *   npm run sepay:simulate -- DH-B9688D6A 231000 --id 123456      (gửi lại đúng id cũ -> thử chống trùng)
 *   npm run sepay:simulate -- DH-B9688D6A 100000                  (thiếu tiền -> đơn vẫn chờ thanh toán)
 *   npm run sepay:simulate -- DH-B9688D6A 231000 --bad-signature  (chữ ký sai -> API trả 401)
 *   npm run sepay:simulate -- DH-B9688D6A 231000 --url https://xxx.trycloudflare.com  (gửi qua tunnel)
 */
import crypto from 'node:crypto';
import { env } from '../src/config/env.js';
import { signSepayPayload } from '../src/modules/payments/sepay-signature.js';

const args = process.argv.slice(2);
const option = (name) => {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : undefined;
};
const [orderCode, amountText] = args.filter((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--'));

if (!orderCode || !/^\d+$/.test(amountText ?? '')) {
  console.error('Cách dùng: npm run sepay:simulate -- <mã đơn DH-XXXXXXXX> <số tiền> [--id N] [--url URL] [--bad-signature]');
  process.exit(1);
}
if (!env.SEPAY_WEBHOOK_SECRET) {
  console.error('Chưa có SEPAY_WEBHOOK_SECRET trong apps/api/.env -> webhook đang tắt.');
  process.exit(1);
}

// Giờ Việt Nam dạng "YYYY-MM-DD HH:mm:ss" giống SePay
const vnNow = new Date(Date.now() + 7 * 3600 * 1000).toISOString().replace('T', ' ').slice(0, 19);
const payload = {
  id: Number(option('--id') ?? crypto.randomInt(100_000_000, 999_999_999)),
  gateway: env.VIETQR_BANK_NAME,
  transactionDate: vnNow,
  accountNumber: env.VIETQR_ACCOUNT_NUMBER,
  subAccount: null,
  code: null,
  // Như app ngân hàng thật: bỏ dấu "-" của mã đơn
  content: `${orderCode.replace('-', '')} thanh toan don hang`,
  transferType: 'in',
  transferAmount: Number(amountText),
  accumulated: 0,
  referenceCode: `SIM${Date.now()}`,
  description: '',
};

const body = JSON.stringify(payload);
const headers = { 'Content-Type': 'application/json' };
const secret = args.includes('--bad-signature') ? 'sai-secret' : env.SEPAY_WEBHOOK_SECRET;
if (env.SEPAY_WEBHOOK_AUTH === 'apikey') {
  headers.Authorization = `Apikey ${secret}`;
} else {
  const timestamp = String(Math.floor(Date.now() / 1000));
  headers['X-SePay-Timestamp'] = timestamp;
  headers['X-SePay-Signature'] = `sha256=${signSepayPayload(secret, timestamp, Buffer.from(body))}`;
}

const baseUrl = (option('--url') ?? `http://localhost:${env.PORT}`).replace(/\/$/, '');
const response = await fetch(`${baseUrl}/payments/sepay/webhook`, { method: 'POST', headers, body });
console.log(`Gửi giao dịch id=${payload.id}, ${payload.transferAmount} đ, nội dung "${payload.content}"`);
console.log(`-> HTTP ${response.status}  kết quả đối chiếu: ${response.headers.get('x-bank-txn-result') ?? '-'}`);
console.log(`-> ${await response.text()}`);
