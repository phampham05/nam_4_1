/**
 * Tạo bản sao lưu MÃ HÓA (Giai đoạn 6C): DB (mysqldump) + ảnh upload -> backups/backup-YYYYMMDD-HHMMSS.enc
 *   npm run backup
 * - Mật khẩu nhập khi chạy (không hiện ra màn hình, không lưu ở đâu). MẤT MẬT KHẨU = KHÔNG KHÔI PHỤC ĐƯỢC.
 * - Chỉ giữ BACKUP_KEEP bản mới nhất (mặc định 7).
 */
import { createBackup } from '../src/backup/backup.service.js';
import { assertPassword, MIN_PASSWORD_LENGTH } from '../src/backup/backup-crypto.js';
import { formatBytes } from '../src/backup/files.js';
import { askHidden } from '../src/backup/prompt.js';
import { relative } from '../src/backup/report.js';
import { closeDatabase } from '../src/config/database.js';

try {
  console.log(`Sao lưu mã hóa AES-256-GCM. Mật khẩu tối thiểu ${MIN_PASSWORD_LENGTH} ký tự, hãy ghi nhớ hoặc cất ở nơi an toàn.`);
  const password = await askHidden('Mật khẩu sao lưu: ');
  assertPassword(password);
  if ((await askHidden('Nhập lại mật khẩu: ')) !== password) throw new Error('Hai lần nhập mật khẩu không khớp');

  const started = Date.now();
  const { outPath, size, removed } = await createBackup(password);
  console.log(`✅ Đã tạo ${relative(outPath)} (${formatBytes(size)}, ${((Date.now() - started) / 1000).toFixed(1)} giây)`);
  if (removed.length) console.log(`   Đã xóa ${removed.length} bản cũ: ${removed.join(', ')}`);
  console.log('   Kiểm tra lại: npm run backup:verify -- ' + relative(outPath));
} catch (err) {
  console.error(`❌ ${err.message}`);
  process.exitCode = 1;
} finally {
  await closeDatabase();
}
