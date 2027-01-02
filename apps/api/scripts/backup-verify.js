/**
 * Kiểm tra 1 bản sao lưu: đúng mật khẩu, không bị sửa, đủ file (SHA-256). KHÔNG thay đổi gì.
 *   npm run backup:verify -- backups/backup-20270102-110000.enc
 * Không truyền file -> liệt kê các bản sao lưu hiện có.
 */
import { listBackups, verifyBackup } from '../src/backup/backup.service.js';
import { askHidden } from '../src/backup/prompt.js';
import { printBackupList, printManifest, resolveBackupPath } from '../src/backup/report.js';
import { closeDatabase } from '../src/config/database.js';

try {
  const file = process.argv[2];
  if (!file) {
    printBackupList(await listBackups());
  } else {
    const filePath = resolveBackupPath(file);
    const password = await askHidden('Mật khẩu sao lưu: ');
    const manifest = await verifyBackup(filePath, password);
    console.log('✅ Bản sao lưu nguyên vẹn: đúng mật khẩu, không bị sửa, SHA-256 từng file khớp manifest.');
    printManifest(manifest);
  }
} catch (err) {
  console.error(`❌ ${err.message}`);
  process.exitCode = 1;
} finally {
  await closeDatabase();
}
