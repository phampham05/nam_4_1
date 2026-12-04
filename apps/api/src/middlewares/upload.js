import multer from 'multer';
import { AppError } from '../common/errors/app-error.js';

/**
 * Nhận 1 file từ form multipart (lưu tạm trong RAM, chưa ghi ra ổ đĩa).
 * Mọi lỗi (thiếu file, file quá lớn...) đều chuyển thành AppError với mã lỗi chuẩn.
 */
export function singleFile(fieldName, { maxBytes, errorKey }) {
  const handler = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxBytes, files: 1 },
  }).single(fieldName);

  return (req, res, next) => {
    handler(req, res, (err) => {
      if (err) {
        const tooLarge = err.code === 'LIMIT_FILE_SIZE';
        const maxMb = Math.round((maxBytes / 1024 / 1024) * 10) / 10;
        return next(new AppError(errorKey, tooLarge ? `File is too large (max ${maxMb}MB)` : undefined));
      }
      if (!req.file) return next(new AppError(errorKey, `Field "${fieldName}" must contain a file`));
      return next();
    });
  };
}
