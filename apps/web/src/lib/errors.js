/** Thông điệp tiếng Việt cho các mã lỗi thường gặp (server trả thông điệp tiếng Anh như bản Java) */
const MESSAGES = {
  1001: 'Dữ liệu không hợp lệ',
  1006: 'Bạn chưa đăng nhập hoặc phiên đăng nhập đã hết hạn',
  1007: 'Bạn không có quyền thực hiện thao tác này',
  1009: 'Lỗi cơ sở dữ liệu, vui lòng thử lại',
  1010: 'Dữ liệu gửi lên không đúng định dạng',
  1012: 'Không tìm thấy sách',
  1022: 'Tài khoản đã bị khóa',
  1404: 'Không tìm thấy dữ liệu',
  1429: 'Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút',
  1450: 'File import không hợp lệ hoặc không được hỗ trợ',
  1451: 'File import còn dòng lỗi, hãy sửa rồi thử lại',
  1452: 'Ảnh phải là JPG, PNG hoặc WEBP và không quá 2MB',
  9999: 'Có lỗi không xác định, vui lòng thử lại',
};

/**
 * Lấy thông điệp hiển thị cho người dùng.
 * Lỗi validation (1001) giữ chi tiết của server vì cho biết sai ở trường nào.
 */
export function errorMessage(error, fallback = 'Có lỗi xảy ra, vui lòng thử lại') {
  if (!error) return fallback;
  if (error.code === 1001 && error.message) return `${MESSAGES[1001]}: ${error.message}`;
  return MESSAGES[error.code] ?? error.message ?? fallback;
}
