/**
 * Khôi phục từ bản sao lưu mã hóa (GHI ĐÈ DB và ảnh upload hiện tại).
 *   npm run backup:restore -- backups/backup-20270102-110000.enc
 * Trình tự an toàn:
 *   1. Kiểm tra trọn file (mật khẩu, toàn vẹn, SHA-256) - chưa đụng gì
 *   2. Hỏi xác nhận: phải gõ YES
 *   3. Tự sao lưu trạng thái HIỆN TẠI -> backups/backup-...-truoc-khoi-phuc.enc (cùng mật khẩu)
 *   4. Xóa bảng cũ, nạp dump.sql; thay thư mục ảnh
 * Nên dừng `npm run dev:api` trước khi khôi phục.
 */
import { createBackup, listBackups, restoreBackup, verifyBackup } from '../src/backup/backup.service.js';
import { askHidden, askLine } from '../src/backup/prompt.js';
import { printBackupList, printManifest, relative, resolveBackupPath } from '../src/backup/report.js';
import { closeDatabase } from '../src/config/database.js';

try {
  const file = process.argv[2];
  if (!file) {
    console.log('Cách dùng: npm run backup:restore -- <file .enc>\n');
    printBackupList(await listBackups());
  } else {
    const filePath = resolveBackupPath(file);
    const password = await askHidden('Mật khẩu của bản sao lưu: ');

    console.log('Đang kiểm tra bản sao lưu...');
    const manifest = await verifyBackup(filePath, password);
    console.log('✅ Bản sao lưu nguyên vẹn.');
    printManifest(manifest);

    console.log('\n⚠️  Khôi phục sẽ GHI ĐÈ toàn bộ database và ảnh upload hiện tại. Hãy dừng `npm run dev:api` trước.');
    if ((await askLine('Gõ YES để tiếp tục: ')) !== 'YES') {
      console.log('Đã hủy, không thay đổi gì.');
    } else {
      console.log('Đang sao lưu trạng thái hiện tại (phòng khi cần quay lại)...');
      const safety = await createBackup(password, { suffix: '-truoc-khoi-phuc', prune: false });
      console.log(`   -> ${relative(safety.outPath)}`);

      console.log('Đang khôi phục...');
      try {
        const { imageCount } = await restoreBackup(filePath, password);
        console.log(`✅ Đã khôi phục database và ${imageCount} ảnh. Chạy lại: npm run db:migrate && npm run dev:api`);
      } catch (err) {
        if (err.dbTouched) {
          err.message += `\n   Database có thể đang dở dang. Quay lại trạng thái trước bằng:\n   npm run backup:restore -- ${relative(safety.outPath)}`;
        }
        throw err;
      }
    }
  }
} catch (err) {
  console.error(`❌ ${err.message}`);
  process.exitCode = 1;
} finally {
  await closeDatabase();
}
