import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';

/** Tên file sao lưu định kỳ: backup-YYYYMMDD-HHMMSS.enc (giờ máy) */
export const BACKUP_FILE_PATTERN = /^backup-\d{8}-\d{6}\.enc$/;

const pad = (n) => String(n).padStart(2, '0');
export function timestampName(date = new Date(), suffix = '') {
  const d = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`;
  const t = `${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
  return `backup-${d}-${t}${suffix}.enc`;
}

/**
 * Giữ `keep` bản mới nhất (theo tên = theo thời gian), xóa các bản cũ hơn.
 * Chỉ động tới file đúng mẫu backup-YYYYMMDD-HHMMSS.enc; bản "trước khi khôi phục" không bị tự xóa.
 * Trả về danh sách tên file đã xóa.
 */
export async function pruneBackups(dir, keep) {
  const names = (await fsp.readdir(dir)).filter((n) => BACKUP_FILE_PATTERN.test(n)).sort().reverse();
  const removed = names.slice(keep);
  for (const name of removed) await fsp.rm(path.join(dir, name), { force: true });
  return removed;
}

/** Liệt kê mọi file trong thư mục (đệ quy, bỏ qua symlink), đường dẫn dạng "a/b.jpg", sắp xếp cố định */
export async function listFiles(root) {
  const out = [];
  async function walk(rel) {
    const abs = path.join(root, rel);
    const items = await fsp.readdir(abs, { withFileTypes: true });
    for (const item of items.sort((a, b) => a.name.localeCompare(b.name))) {
      const childRel = rel ? `${rel}/${item.name}` : item.name;
      if (item.isDirectory()) await walk(childRel);
      else if (item.isFile()) out.push(childRel);
    }
  }
  if (fs.existsSync(root)) await walk('');
  return out;
}

/** Nơi nhận 1 file khi giải nén: tạo thư mục cha, chặn ghi ra ngoài `root` */
export function fileSink(root, relPath) {
  const target = path.resolve(root, relPath);
  if (!target.startsWith(path.resolve(root) + path.sep)) throw new Error(`Đường dẫn vượt ra ngoài thư mục đích: ${relPath}`);
  let stream = null;
  return {
    async write(chunk) {
      if (!stream) {
        await fsp.mkdir(path.dirname(target), { recursive: true });
        stream = fs.createWriteStream(target, { mode: 0o644 });
      }
      if (!stream.write(chunk)) await new Promise((resolve) => stream.once('drain', resolve));
    },
    async close() {
      if (!stream) {
        await fsp.mkdir(path.dirname(target), { recursive: true });
        await fsp.writeFile(target, Buffer.alloc(0));
        return;
      }
      await new Promise((resolve, reject) => stream.end((err) => (err ? reject(err) : resolve())));
    },
  };
}

export const formatBytes = (n) =>
  n < 1024 ? `${n} B` : n < 1024 ** 2 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1024 ** 2).toFixed(1)} MB`;
