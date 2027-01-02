import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pool } from '../config/database.js';
import { API_ROOT, env, UPLOAD_ROOT } from '../config/env.js';
import { packArchive, unpackArchive } from './archive.js';
import { openEncrypted, writeEncrypted } from './backup-crypto.js';
import { fileSink, listFiles, pruneBackups, timestampName } from './files.js';
import { assertContainerRunning, buildDropPrelude, mysqldumpStream, mysqlImportSink } from './mysql-docker.js';

/**
 * Sao lưu mã hóa - Giai đoạn 6C.
 * Một file .enc chứa: dump.sql (toàn bộ DB) + uploads/... (ảnh sách) + manifest.json (SHA-256 từng file).
 */
export const PROJECT_ROOT = path.resolve(API_ROOT, '..', '..');
export const BACKUP_DIR = path.resolve(PROJECT_ROOT, env.BACKUP_DIR);

const dbOptions = () => ({ container: env.DB_CONTAINER, user: env.DB_USER, password: env.DB_PASSWORD, database: env.DB_NAME });

async function* backupEntries() {
  yield { name: 'dump.sql', source: mysqldumpStream(dbOptions()) };
  for (const rel of await listFiles(UPLOAD_ROOT)) {
    yield { name: `uploads/${rel}`, source: fs.createReadStream(path.join(UPLOAD_ROOT, rel)) };
  }
}

/** Tạo 1 bản sao lưu. suffix: phần thêm vào tên file (vd: bản tạo tự động trước khi khôi phục). */
export async function createBackup(password, { suffix = '', prune = true } = {}) {
  await assertContainerRunning(env.DB_CONTAINER);
  await fsp.mkdir(BACKUP_DIR, { recursive: true, mode: 0o700 });

  const outPath = path.join(BACKUP_DIR, timestampName(new Date(), suffix));
  const meta = { createdAt: new Date().toISOString(), database: env.DB_NAME, host: os.hostname() };
  const size = await writeEncrypted(outPath, password, packArchive(backupEntries(), meta));
  const removed = prune ? await pruneBackups(BACKUP_DIR, env.BACKUP_KEEP) : [];
  return { outPath, size, removed };
}

/** Giải mã trọn file + kiểm tra SHA-256 từng file, KHÔNG ghi gì ra ổ đĩa. Trả về manifest. */
export async function verifyBackup(filePath, password) {
  return unpackArchive(await openEncrypted(filePath, password));
}

/**
 * Khôi phục (gọi SAU khi verifyBackup thành công):
 * 1. Xóa mọi bảng hiện có rồi nạp dump.sql vào MySQL
 * 2. Giải nén ảnh vào thư mục tạm cạnh uploads/, xong mới thay thế uploads/ cũ
 */
export async function restoreBackup(filePath, password) {
  const [objects] = await pool.query(
    'SELECT TABLE_NAME AS name, TABLE_TYPE AS type FROM information_schema.TABLES WHERE TABLE_SCHEMA = ?',
    [env.DB_NAME],
  );
  const staging = `${UPLOAD_ROOT}.__restoring`;
  await fsp.rm(staging, { recursive: true, force: true });
  await fsp.mkdir(staging, { recursive: true });

  let dbRestored = false;
  let dbTouched = false; // đã bắt đầu xóa / nạp DB (lỗi sau thời điểm này -> DB có thể dở dang)
  let imageCount = 0;
  try {
    const manifest = await unpackArchive(await openEncrypted(filePath, password), {
      onEntry: (name) => {
        if (name === 'dump.sql') {
          const sink = mysqlImportSink({ ...dbOptions(), prelude: buildDropPrelude(objects) });
          return {
            write: async (chunk) => {
              dbTouched = true;
              await sink.write(chunk);
            },
            close: async () => {
              await sink.close();
              dbRestored = true;
            },
          };
        }
        if (name.startsWith('uploads/')) {
          imageCount += 1;
          return fileSink(staging, name.slice('uploads/'.length));
        }
        return null; // mục lạ (bản sao lưu đời sau) -> bỏ qua
      },
    });
    if (!dbRestored) throw new Error('Bản sao lưu không có dump.sql');

    // Thay thư mục ảnh: cũ -> xóa (đã nằm trong bản sao lưu an toàn), tạm -> uploads
    const old = `${UPLOAD_ROOT}.__old`;
    await fsp.rm(old, { recursive: true, force: true });
    if (fs.existsSync(UPLOAD_ROOT)) await fsp.rename(UPLOAD_ROOT, old);
    await fsp.rename(staging, UPLOAD_ROOT);
    await fsp.rm(old, { recursive: true, force: true });
    return { manifest, imageCount };
  } catch (err) {
    await fsp.rm(staging, { recursive: true, force: true });
    err.dbTouched = dbTouched;
    throw err;
  }
}

export async function listBackups() {
  if (!fs.existsSync(BACKUP_DIR)) return [];
  const names = (await fsp.readdir(BACKUP_DIR)).filter((n) => n.endsWith('.enc')).sort().reverse();
  return Promise.all(names.map(async (name) => ({ name, size: (await fsp.stat(path.join(BACKUP_DIR, name))).size })));
}
