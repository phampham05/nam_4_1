/**
 * Kiểm tra HTTPS cục bộ (Giai đoạn 6D) - dùng để chụp ảnh minh chứng cho báo cáo.
 *   npm run https:check            (web đang chạy: npm run dev:web)
 * 1. Bắt tay TLS với https://localhost:5173, xác minh chứng chỉ bằng CA của dự án
 * 2. Xem các header bảo mật của trang + cookie refresh có cờ Secure
 * 3. Gõ http:// vào cổng https -> bị từ chối
 * 4. API (HTTP thường) KHÔNG truy cập được từ địa chỉ mạng LAN của máy
 */
import fs from 'node:fs';
import https from 'node:https';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import tls from 'node:tls';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const CA = path.join(ROOT, 'certs', 'ca.crt');
const WEB_PORT = Number(process.argv[2] ?? 5173);
const API_PORT = 8080;
let failed = 0;

const ok = (msg) => console.log(`  ✅ ${msg}`);
const bad = (msg) => {
  failed += 1;
  console.log(`  ❌ ${msg}`);
};

if (!fs.existsSync(CA)) {
  console.error('❌ Chưa có certs/ca.crt. Chạy: npm run https:certs');
  process.exit(1);
}
const ca = fs.readFileSync(CA);

function handshake() {
  return new Promise((resolve, reject) => {
    const socket = tls.connect({ host: 'localhost', port: WEB_PORT, servername: 'localhost', ca }, () => {
      const cert = socket.getPeerCertificate(true);
      const result = {
        authorized: socket.authorized,
        error: socket.authorizationError,
        protocol: socket.getProtocol(),
        cipher: socket.getCipher(),
        cert,
      };
      socket.end();
      resolve(result);
    });
    socket.on('error', reject);
  });
}

function get(pathName, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = https.request(
      { host: 'localhost', port: WEB_PORT, servername: 'localhost', path: pathName, method: 'GET', ca, headers: { Host: `localhost:${WEB_PORT}`, ...headers } },
      (res) => {
        res.resume();
        res.on('end', () => resolve(res));
      },
    );
    req.on('error', reject);
    req.end();
  });
}

function post(pathName, body) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(body);
    const req = https.request(
      {
        host: '127.0.0.1',
        port: WEB_PORT,
        servername: 'localhost',
        path: pathName,
        method: 'POST',
        ca,
        headers: { Host: `localhost:${WEB_PORT}`, 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) },
      },
      (res) => {
        res.resume();
        res.on('end', () => resolve(res));
      },
    );
    req.on('error', reject);
    req.end(data);
  });
}

function plainHttp() {
  return new Promise((resolve) => {
    const socket = net.connect({ host: 'localhost', port: WEB_PORT }, () => socket.write(`GET / HTTP/1.1\r\nHost: localhost\r\n\r\n`));
    let reply = '';
    socket.on('data', (d) => (reply += d));
    socket.on('close', () => resolve(reply));
    socket.on('error', () => resolve(reply));
    socket.setTimeout(2000, () => socket.destroy());
  });
}

function canConnect(host, port) {
  return new Promise((resolve) => {
    const socket = net.connect({ host, port });
    socket.setTimeout(1500, () => (socket.destroy(), resolve(false)));
    socket.on('connect', () => (socket.destroy(), resolve(true)));
    socket.on('error', () => resolve(false));
  });
}

console.log(`\n1) Bắt tay TLS với https://localhost:${WEB_PORT}`);
try {
  const h = await handshake();
  if (h.authorized) ok(`Chứng chỉ hợp lệ, được ký bởi "${h.cert.issuer.CN}"`);
  else bad(`Chứng chỉ KHÔNG hợp lệ: ${h.error}`);
  console.log(`     Giao thức : ${h.protocol}   Bộ mã hóa: ${h.cipher.name}`);
  console.log(`     Chứng chỉ : CN=${h.cert.subject.CN}  SAN=${h.cert.subjectaltname}`);
  console.log(`     Hiệu lực  : ${h.cert.valid_from} -> ${h.cert.valid_to}`);
  console.log(`     SHA-256   : ${h.cert.fingerprint256}`);
  if (['TLSv1.2', 'TLSv1.3'].includes(h.protocol)) ok(`Đang dùng ${h.protocol} (web đặt tối thiểu TLS 1.2)`);
  else bad(`Giao thức cũ: ${h.protocol}`);
} catch (err) {
  bad(`Không kết nối được (${err.code ?? err.message}). Web đã chạy bằng https chưa? npm run dev:web`);
  process.exit(1);
}

console.log('\n2) Header bảo mật và cookie');
const page = await get('/');
for (const header of ['content-security-policy', 'x-content-type-options', 'x-frame-options', 'referrer-policy']) {
  if (page.headers[header]) ok(`${header}: ${String(page.headers[header]).slice(0, 70)}${String(page.headers[header]).length > 70 ? '…' : ''}`);
  else bad(`Thiếu header ${header}`);
}
try {
  // Đăng nhập khách bằng tài khoản demo để xem cookie refresh (bỏ qua nếu tài khoản đã bật 2FA)
  const res = await post('/api/auth/token', { email: 'a@gmail.com', password: '123456', area: 'shop' });
  const cookie = (res.headers['set-cookie'] ?? []).find((c) => c.startsWith('np_refresh='));
  if (!cookie) console.log(`     (bỏ qua: đăng nhập a@gmail.com trả HTTP ${res.statusCode}, không có cookie để kiểm tra)`);
  else {
    const flags = cookie.split(';').slice(1).map((s) => s.trim());
    console.log(`     Set-Cookie: np_refresh=…; ${flags.join('; ')}`);
    if (flags.some((f) => f.toLowerCase() === 'secure')) ok('Cookie refresh có cờ Secure (chỉ gửi qua HTTPS)');
    else bad('Cookie refresh THIẾU cờ Secure - API đã khởi động lại sau khi áp gói 6D chưa?');
    if (flags.some((f) => f.toLowerCase() === 'httponly')) ok('Cookie có HttpOnly (JavaScript không đọc được)');
    if (flags.some((f) => f.toLowerCase() === 'samesite=strict')) ok('Cookie có SameSite=Strict (chống CSRF)');
  }
} catch (err) {
  console.log(`     (bỏ qua kiểm tra cookie: ${err.message})`);
}

console.log(`\n3) Gõ http://localhost:${WEB_PORT} (không mã hóa)`);
const reply = await plainHttp();
if (!reply.startsWith('HTTP/1.1 200')) ok('Cổng web không phục vụ HTTP thường (dữ liệu không đi dạng rõ)');
else bad('Cổng web vẫn trả trang qua HTTP thường');

console.log('\n4) API chỉ nghe trên máy này');
if (await canConnect('127.0.0.1', API_PORT)) ok(`127.0.0.1:${API_PORT} -> kết nối được (để proxy Vite dùng)`);
else console.log(`     (API chưa chạy ở ${API_PORT}: npm run dev:api)`);
const lanIps = Object.values(os.networkInterfaces())
  .flat()
  .filter((i) => i && i.family === 'IPv4' && !i.internal)
  .map((i) => i.address);
for (const ip of lanIps) {
  if (await canConnect(ip, API_PORT)) bad(`${ip}:${API_PORT} (mạng LAN) vẫn kết nối được tới API HTTP`);
  else ok(`${ip}:${API_PORT} (mạng LAN) -> bị từ chối`);
}

console.log(failed ? `\n❌ ${failed} mục chưa đạt` : '\n✅ HTTPS cục bộ hoạt động đúng');
process.exitCode = failed ? 1 : 0;
