import mysql from 'mysql2/promise';
import { env } from './env.js';

/**
 * Connection pool tới MySQL (container np-mysql).
 * Mọi câu truy vấn đều dùng placeholder (?) để driver tự escape -> chống SQL Injection.
 *
 * Quy ước trong các repository: tham số `db` là `pool` hoặc 1 connection
 * đang nằm trong transaction (cả 2 đều có hàm query giống nhau).
 */
export const pool = mysql.createPool({
  host: env.DB_HOST,
  port: env.DB_PORT,
  database: env.DB_NAME,
  user: env.DB_USER,
  password: env.DB_PASSWORD,
  charset: 'utf8mb4',
  timezone: 'Z', // DB đang lưu giờ UTC (giống cấu hình Hibernate cũ)
  dateStrings: ['DATE'], // cột DATE (vd: dob) trả về dạng 'YYYY-MM-DD' như LocalDate của Java
  connectionLimit: 10,
  waitForConnections: true,
});

/** Chạy nhiều câu lệnh trong 1 transaction: lỗi ở bất kỳ bước nào -> rollback toàn bộ */
export async function withTransaction(work) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await work(conn);
    await conn.commit();
    return result;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

export async function checkDatabaseConnection() {
  const connection = await pool.getConnection();
  try {
    await connection.ping();
  } finally {
    connection.release();
  }
}

export async function closeDatabase() {
  await pool.end();
}

/** Lấy mã lỗi MySQL (vd: 'ER_DUP_ENTRY') từ một error bất kỳ */
export function mysqlErrorCode(err) {
  return typeof err === 'object' && err !== null && 'code' in err ? String(err.code) : undefined;
}
