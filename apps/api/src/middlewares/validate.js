/**
 * Kiểm tra body theo schema zod.
 * - Sai dữ liệu -> ZodError -> errorHandler trả về mã lỗi chuẩn.
 * - Field KHÔNG khai báo trong schema bị loại bỏ -> chống mass assignment
 *   (vd: người dùng tự gửi "roles": ["ADMIN"] khi đăng ký sẽ bị bỏ qua).
 */
export function validateBody(schema) {
  return (req, res, next) => {
    req.body = schema.parse(req.body ?? {});
    next();
  };
}
