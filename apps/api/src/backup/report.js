import fs from 'node:fs';
import path from 'node:path';
import { BACKUP_DIR, PROJECT_ROOT } from './backup.service.js';
import { formatBytes } from './files.js';

/**
 * Tìm file .enc người dùng gõ: đường dẫn tuyệt đối, hoặc tương đối so với thư mục chạy lệnh,
 * thư mục gốc dự án, hoặc thư mục backups/ (gõ mỗi tên file cũng được).
 */
export function resolveBackupPath(file) {
  const bases = [process.env.INIT_CWD, process.cwd(), PROJECT_ROOT, BACKUP_DIR].filter(Boolean);
  const candidates = path.isAbsolute(file) ? [file] : bases.map((base) => path.resolve(base, file));
  const found = candidates.find((candidate) => fs.existsSync(candidate) && fs.statSync(candidate).isFile());
  if (!found) throw new Error(`Không tìm thấy file ${file}`);
  return found;
}

export const relative = (p) => path.relative(PROJECT_ROOT, p);

export function printBackupList(list) {
  if (!list.length) return console.log(`Chưa có bản sao lưu nào trong ${relative(BACKUP_DIR) || '.'}/`);
  console.log('Các bản sao lưu (mới nhất trước):');
  list.forEach((b) => console.log(`  ${relative(path.join(BACKUP_DIR, b.name))}  ${formatBytes(b.size)}`));
}

export function printManifest(manifest) {
  const images = manifest.files.filter((f) => f.name.startsWith('uploads/'));
  const dump = manifest.files.find((f) => f.name === 'dump.sql');
  console.log(`   Tạo lúc : ${new Date(manifest.createdAt).toLocaleString('vi-VN')} (máy ${manifest.host ?? '?'})`);
  console.log(`   Database: ${manifest.database} - dump.sql ${formatBytes(dump?.size ?? 0)}`);
  console.log(`   Ảnh     : ${images.length} file, ${formatBytes(images.reduce((s, f) => s + f.size, 0))}`);
}
