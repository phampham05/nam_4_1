import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { AppError } from '../../common/errors/app-error.js';
import { env, UPLOAD_ROOT } from '../../config/env.js';

export const MAX_IMAGE_BYTES = 2 * 1024 * 1024; // 2MB
export const BOOK_IMAGE_DIR = path.join(UPLOAD_ROOT, 'books');

/**
 * Nhận dạng loại ảnh bằng "magic bytes" (vài byte đầu file), KHÔNG tin vào đuôi file
 * hay Content-Type do trình duyệt gửi lên -> chặn upload file độc hại đổi đuôi thành .png
 */
export function detectImageType(buffer) {
  if (!buffer || buffer.length < 12) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'jpg';
  if (buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  return null;
}

/** Lưu ảnh bìa vào apps/api/uploads/books với tên ngẫu nhiên, trả về giống ImageUploadResponse.java */
export async function saveBookImage(file) {
  const ext = detectImageType(file.buffer);
  if (!ext) throw new AppError('INVALID_IMAGE_FILE');

  // Tên file ngẫu nhiên -> không ghi đè file khác, không bị chèn đường dẫn kiểu "../../"
  const fileName = `${crypto.randomUUID()}.${ext}`;
  await fs.mkdir(BOOK_IMAGE_DIR, { recursive: true });
  await fs.writeFile(path.join(BOOK_IMAGE_DIR, fileName), file.buffer);

  return {
    url: `${env.PUBLIC_BASE_URL}/uploads/books/${fileName}`,
    publicId: `books/${fileName}`,
    originalFilename: path.basename(file.originalname ?? '').slice(0, 255),
  };
}
