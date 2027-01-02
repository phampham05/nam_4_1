/** Thông điệp tiếng Việt cho các mã lỗi thường gặp (server trả thông điệp tiếng Anh như bản Java) */
const MESSAGES = {
  1001: 'Dữ liệu không hợp lệ',
  1006: 'Bạn chưa đăng nhập hoặc phiên đăng nhập đã hết hạn',
  1007: 'Bạn không có quyền thực hiện thao tác này',
  1009: 'Lỗi cơ sở dữ liệu, vui lòng thử lại',
  1010: 'Dữ liệu gửi lên không đúng định dạng',
  1011: 'Số lượng vượt quá số sách còn trong kho',
  1012: 'Không tìm thấy sách',
  1013: 'Giỏ hàng đang trống',
  1014: 'Không tìm thấy sách trong giỏ hàng',
  1015: 'Không tìm thấy đơn hàng',
  1016: 'Phương thức thanh toán không hợp lệ',
  1017: 'Đơn hàng này đã được thanh toán',
  1018: 'Chỉ xác nhận thanh toán được với đơn chuyển khoản',
  1019: 'Số lượng phải lớn hơn 0',
  1022: 'Tài khoản đã bị khóa',
  1028: 'Đơn hàng đang giao hoặc đã kết thúc, không thể hủy',
  1029: 'Trạng thái đơn hàng không hợp lệ',
  1030: 'Không thể chuyển đơn sang trạng thái này',
  1404: 'Không tìm thấy dữ liệu',
  1429: 'Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút',
  1031: 'Không tìm thấy đánh giá',
  1032: 'Trạng thái đánh giá không hợp lệ',
  1033: 'Bạn đã đánh giá sách này rồi',
  1034: 'Bạn không có quyền sửa đánh giá này',
  1453: 'Chỉ khách đã nhận sách mới được đánh giá',
  1450: 'File import không hợp lệ hoặc không được hỗ trợ',
  1451: 'File import còn dòng lỗi, hãy sửa rồi thử lại',
  1452: 'Ảnh phải là JPG, PNG hoặc WEBP và không quá 2MB',
  1500: 'AI chưa sẵn sàng: hãy kiểm tra Ollama đang chạy và đã tải mô hình',
  1023: 'Mật khẩu hiện tại không đúng',
  // Xác thực 2 lớp (Giai đoạn 6B)
  1801: 'Mã xác thực không đúng hoặc đã được dùng',
  1802: 'Phiên xác thực 2 lớp đã hết hạn (5 phút), vui lòng đăng nhập lại',
  1803: 'Bạn đã nhập sai mã quá 5 lần, vui lòng thử lại sau 15 phút',
  1804: 'Tài khoản đã bật xác thực 2 lớp',
  1805: 'Tài khoản chưa bật xác thực 2 lớp',
  1806: 'Hãy tạo mã QR trước khi nhập mã xác nhận',
  1807: 'Tài khoản ADMIN bắt buộc dùng xác thực 2 lớp, không thể tắt',
  1808: 'Tài khoản ADMIN cần cài xác thực 2 lớp, vui lòng đăng nhập lại',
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
