import mysql from 'mysql2/promise';
import { env } from './env.js';

/**
 * Connection pool tới MySQL (container np-mysql).
 * Mọi câu truy vấn đều dùng placeholder (?) để driver tự escape -> chống SQL Injection.
 */
export const pool = mysql.createPool({
  host: env.DB_HOST,
  port: env.DB_PORT,
  database: env.DB_NAME,
  user: env.DB_USER,
  password: env.DB_PASSWORD,
  charset: 'utf8mb4',
  timezone: 'Z', // DB đang lưu giờ UTC (giống cấu hình Hibernate cũ)
  dateStrings: ['DATE'], // cột DATE trả về dạng 'YYYY-MM-DD' như LocalDate của Java
  connectionLimit: 10,
  waitForConnections: true,
});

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
