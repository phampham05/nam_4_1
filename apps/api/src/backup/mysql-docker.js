import { spawn } from 'node:child_process';
import { once } from 'node:events';

/**
 * Chạy mysqldump / mysql BÊN TRONG container MySQL (máy Mac không cần cài MySQL client).
 * Mật khẩu DB truyền qua biến môi trường MYSQL_PWD (`docker exec -e MYSQL_PWD`), không nằm trên dòng lệnh
 * -> không lộ khi xem danh sách tiến trình (ps).
 */
const withPassword = (password) => ({ ...process.env, MYSQL_PWD: password });

function waitExit(child) {
  return new Promise((resolve, reject) => {
    child.once('error', (err) =>
      reject(err.code === 'ENOENT' ? new Error('Không tìm thấy lệnh docker. Hãy mở Docker Desktop.') : err),
    );
    child.once('close', resolve);
  });
}

export async function assertContainerRunning(container) {
  const child = spawn('docker', ['inspect', '-f', '{{.State.Running}}', container], { stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  child.stdout.on('data', (d) => (out += d));
  const code = await waitExit(child);
  if (code !== 0 || out.trim() !== 'true') {
    throw new Error(`Container ${container} chưa chạy. Chạy: npm run db:up`);
  }
}

/** Luồng SQL từ mysqldump. Nếu mysqldump lỗi -> ném lỗi ở cuối luồng -> bản sao lưu bị hủy, không để file hỏng. */
export async function* mysqldumpStream({ container, user, password, database }) {
  const args = [
    'exec', '-e', 'MYSQL_PWD', container,
    'mysqldump', '-u', user,
    '--single-transaction', // ảnh chụp nhất quán, không khóa bảng (InnoDB)
    '--no-tablespaces',
    '--hex-blob', // cột BINARY(16) (UUID) giữ nguyên từng byte
    '--triggers',
    '--set-gtid-purged=OFF',
    '--default-character-set=utf8mb4',
    database,
  ];
  const child = spawn('docker', args, { env: withPassword(password), stdio: ['ignore', 'pipe', 'pipe'] });
  let stderr = '';
  child.stderr.on('data', (d) => (stderr += d));
  const exit = waitExit(child);
  exit.catch(() => {});
  yield* child.stdout;
  const code = await exit;
  if (code !== 0) throw new Error(`mysqldump lỗi (mã ${code}): ${stderr.trim()}`);
}

/**
 * Nơi nhận dump.sql khi khôi phục: đẩy thẳng vào `mysql` trong container.
 * prelude: câu SQL chạy trước (xóa bảng hiện có) để DB sau khôi phục giống hệt lúc sao lưu.
 */
export function mysqlImportSink({ container, user, password, database, prelude }) {
  const child = spawn('docker', ['exec', '-i', '-e', 'MYSQL_PWD', container, 'mysql', '-u', user, '--default-character-set=utf8mb4', database], {
    env: withPassword(password),
    stdio: ['pipe', 'inherit', 'pipe'],
  });
  let stderr = '';
  let pipeError = null;
  child.stderr.on('data', (d) => (stderr += d));
  child.stdin.on('error', (err) => (pipeError = err));
  const exit = waitExit(child);
  exit.catch(() => {});

  const write = async (chunk) => {
    if (pipeError) throw new Error(`mysql dừng giữa chừng: ${stderr.trim() || pipeError.message}`);
    if (!child.stdin.write(chunk)) await Promise.race([once(child.stdin, 'drain'), exit]);
  };

  let started = false;
  return {
    async write(chunk) {
      if (!started) {
        started = true;
        await write(Buffer.from(prelude ?? ''));
      }
      await write(chunk);
    },
    async close() {
      child.stdin.end();
      const code = await exit;
      if (code !== 0) throw new Error(`Nạp dữ liệu vào MySQL lỗi (mã ${code}): ${stderr.trim()}`);
    },
  };
}

const quoteId = (name) => `\`${String(name).replace(/`/g, '``')}\``;

/** SQL xóa mọi bảng / view hiện có của DB (tắt kiểm tra khóa ngoại trong lúc xóa) */
export function buildDropPrelude(objects) {
  const lines = ['SET FOREIGN_KEY_CHECKS = 0;'];
  for (const { name, type } of objects) lines.push(`DROP ${type === 'VIEW' ? 'VIEW' : 'TABLE'} IF EXISTS ${quoteId(name)};`);
  lines.push('SET FOREIGN_KEY_CHECKS = 1;', '');
  return lines.join('\n');
}
