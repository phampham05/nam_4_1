import { ErrorCode } from './error-code.js';

/**
 * Tương đương AppException.java: ném ra kèm một mã lỗi nghiệp vụ.
 * Ví dụ: throw new AppError('BOOK_NOT_FOUND');
 */
export class AppError extends Error {
  /**
   * @param {keyof typeof ErrorCode} errorKey Tên mã lỗi trong ErrorCode
   * @param {string} [customMessage] Thông điệp riêng (không bắt buộc)
   */
  constructor(errorKey, customMessage) {
    const def = ErrorCode[errorKey];
    if (!def) throw new Error(`Mã lỗi không tồn tại: ${errorKey}`);

    super(customMessage ?? def.message);
    this.name = 'AppError';
    this.errorKey = errorKey;
    this.def = def;
  }
}
