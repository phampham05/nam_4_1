import { ZodError } from 'zod';
import { AppError } from '../common/errors/app-error.js';
import { ErrorCode, isErrorCodeKey } from '../common/errors/error-code.js';

const fromDef = (def, message) => ({
  status: def.status,
  body: { code: def.code, message: message ?? def.message },
});

/**
 * Validation có thể dùng TÊN mã lỗi làm message, ví dụ:
 *   z.string().min(6, 'INVALID_PASSWORD:min=6')
 * -> code 1004, "Password must be at least 6 characters" (giống bản Java).
 */
export function mapValidationMessage(raw) {
  const [key, params] = raw.split(':', 2);

  if (key && isErrorCodeKey(key)) {
    const def = ErrorCode[key];
    let message = def.message;
    params?.split(',').forEach((pair) => {
      const [name, value] = pair.split('=');
      if (name && value !== undefined) message = message.replace(`{${name}}`, value);
    });
    return { status: 400, body: { code: def.code, message } };
  }

  return { status: 400, body: { code: ErrorCode.INVALID_KEY.code, message: raw } };
}

const hasType = (err, type) => typeof err === 'object' && err !== null && err.type === type;

/** Chuyển MỌI loại lỗi về định dạng { code, message } chuẩn. */
export function mapError(err) {
  // 1. Lỗi nghiệp vụ do code chủ động ném ra
  if (err instanceof AppError) return fromDef(err.def, err.message);

  // 2. Lỗi validation dữ liệu đầu vào (zod)
  if (err instanceof ZodError) {
    return mapValidationMessage(err.issues[0]?.message ?? 'Invalid input');
  }

  // 3. Body JSON sai cú pháp / quá lớn
  if (hasType(err, 'entity.parse.failed')) return fromDef(ErrorCode.INVALID_REQUEST_BODY);
  if (hasType(err, 'entity.too.large')) {
    return fromDef(ErrorCode.INVALID_REQUEST_BODY, 'Request body is too large');
  }

  // 4. Lỗi từ MySQL (có thuộc tính sqlMessage) -> không lộ câu SQL ra ngoài
  if (typeof err === 'object' && err !== null && 'sqlMessage' in err) {
    return fromDef(ErrorCode.DATABASE_ERROR);
  }

  // 5. Còn lại: lỗi không xác định
  return fromDef(ErrorCode.UNCATEGORIZED_EXCEPTION);
}

/**
 * Middleware xử lý lỗi TẬP TRUNG (tương đương GlobalExceptionHandler.java).
 * Express 5 tự chuyển lỗi của hàm async vào đây, không cần try/catch ở từng route.
 * Lưu ý: Express nhận ra middleware xử lý lỗi nhờ hàm có ĐỦ 4 tham số.
 */
// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  const { status, body } = mapError(err);

  // Lỗi 5xx: chỉ ghi chi tiết vào log server, KHÔNG trả về client
  if (status >= 500) console.error('[ERROR]', err);

  res.status(status).json(body);
}

/** Route không tồn tại -> 404 chuẩn. */
export function notFoundHandler(req, res, next) {
  next(new AppError('ROUTE_NOT_FOUND'));
}
