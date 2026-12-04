import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';
import { env } from '../config/env.js';

/**
 * Chạy các file SQL trong thư mục apps/api/migrations theo thứ tự tên file.
 * File đã chạy được ghi vào bảng schema_migrations -> không bao giờ chạy lại lần 2.
 * Cách dùng: npm run db:migrate
 */
const currentDir = path.dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = path.resolve(currentDir, '..', '..', 'migrations');

async function main() {
  const conn = await mysql.createConnection({
    host: env.DB_HOST,
    port: env.DB_PORT,
    database: env.DB_NAME,
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    multipleStatements: true, // 1 file SQL có thể chứa nhiều câu lệnh
  });

  try {
    await conn.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      name VARCHAR(255) NOT NULL PRIMARY KEY,
      applied_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);

    const [rows] = await conn.query('SELECT name FROM schema_migrations');
    const applied = new Set(rows.map((r) => String(r.name)));

    const files = fs
      .readdirSync(MIGRATIONS_DIR)
      .filter((f) => f.endsWith('.sql'))
      .sort();

    let count = 0;
    for (const file of files) {
      if (applied.has(file)) {
        console.log(`  ⏭  ${file} (đã chạy trước đó)`);
        continue;
      }
      const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8');
      await conn.query(sql);
      await conn.query('INSERT INTO schema_migrations (name) VALUES (?)', [file]);
      console.log(`  ✅ ${file}`);
      count += 1;
    }
    console.log(count ? `Đã chạy ${count} migration.` : 'Database đã ở phiên bản mới nhất.');
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  console.error('❌ Migration thất bại:', err);
  process.exit(1);
});
