/**
 * Minh chứng "nameConstraints" của CA dự án (Giai đoạn 6D):
 * giả sử kẻ gian lấy được certs/ca.key và ký chứng chỉ giả cho google.com
 * -> trình duyệt / Node VẪN từ chối, vì CA chỉ được phép ký cho localhost, 127.0.0.0/8, ::1.
 *   npm run https:demo
 * Chứng chỉ giả chỉ tạo trong thư mục tạm và bị xóa ngay, không đụng Keychain.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import tls from 'node:tls';
import { fileURLToPath } from 'node:url';

const CERTS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'certs');
const ca = path.join(CERTS, 'ca.crt');
const caKey = path.join(CERTS, 'ca.key');
if (!fs.existsSync(caKey)) {
  console.error('❌ Chưa có certs/ca.key. Chạy: npm run https:certs');
  process.exit(1);
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'np-nc-'));
const openssl = (...args) => execFileSync('openssl', args, { cwd: tmp, stdio: ['ignore', 'pipe', 'pipe'] });

/** Dùng CA của dự án ký 1 chứng chỉ cho `host` rồi thử bắt tay TLS với nó */
async function tryHost(host, san) {
  const key = path.join(tmp, `${host}.key`);
  const crt = path.join(tmp, `${host}.crt`);
  fs.writeFileSync(path.join(tmp, 'ext.cnf'), `subjectAltName=${san}\nextendedKeyUsage=serverAuth\nbasicConstraints=critical,CA:FALSE\n`);
  openssl('ecparam', '-name', 'prime256v1', '-genkey', '-noout', '-out', key);
  openssl('req', '-new', '-key', key, '-subj', `/CN=${host}`, '-out', 'req.csr');
  openssl('x509', '-req', '-in', 'req.csr', '-CA', ca, '-CAkey', caKey, '-CAserial', path.join(tmp, 'ca.srl'), '-CAcreateserial', '-days', '1', '-sha256', '-extfile', 'ext.cnf', '-out', crt);

  const server = https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(crt) }, (_req, res) => res.end('ok'));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const result = await new Promise((resolve) => {
    const socket = tls.connect({ host: '127.0.0.1', port: server.address().port, servername: host, ca: fs.readFileSync(ca) }, () => {
      resolve(socket.authorized ? 'CHẤP NHẬN' : `TỪ CHỐI (${socket.authorizationError})`);
      socket.end();
    });
    socket.on('error', (err) => resolve(`TỪ CHỐI (${err.code ?? err.message})`));
  });
  server.close();
  if (result === 'CHẤP NHẬN') return result;
  // Lý do chi tiết theo openssl (Node chỉ báo UNSPECIFIED cho lỗi này)
  let reason = '';
  try {
    openssl('verify', '-CAfile', ca, crt);
  } catch (err) {
    reason = String(err.stdout ?? '') + String(err.stderr ?? '');
    reason = /permitted subtree|name constraint/i.exec(reason)?.[0] ?? reason.trim().split('\n')[0];
  }
  return `TỪ CHỐI (${reason || result})`;
}

try {
  console.log('CA dự án ký chứng chỉ cho từng tên miền, rồi kiểm tra như trình duyệt:\n');
  const cases = [
    ['localhost', 'DNS:localhost', 'CHẤP NHẬN'],
    ['google.com', 'DNS:google.com', 'TỪ CHỐI'],
    ['vietcombank.com.vn', 'DNS:vietcombank.com.vn', 'TỪ CHỐI'],
  ];
  let wrong = 0;
  for (const [host, san, expected] of cases) {
    const result = await tryHost(host, san);
    const pass = result.startsWith(expected);
    if (!pass) wrong += 1;
    console.log(`  ${pass ? '✅' : '❌'} ${host.padEnd(20)} -> ${result}`);
  }
  console.log(
    wrong
      ? '\n❌ Kết quả không như mong đợi'
      : '\n✅ Lộ ca.key cũng không giả mạo được trang web thật: CA chỉ hợp lệ cho localhost (permitted subtree).',
  );
  process.exitCode = wrong ? 1 : 0;
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
