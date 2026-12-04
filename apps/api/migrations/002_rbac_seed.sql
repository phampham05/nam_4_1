-- Giai đoạn 1B: dữ liệu phân quyền RBAC (role STAFF + danh sách permission)
-- INSERT IGNORE: chạy lại nhiều lần không bị lỗi, không ghi đè dữ liệu có sẵn.

INSERT IGNORE INTO `role` (`name`, `description`) VALUES
  ('STAFF', 'Nhân viên: quản lý sách, đơn hàng, đánh giá, liên hệ');

INSERT IGNORE INTO `permission` (`name`, `description`) VALUES
  ('BOOK_MANAGE',     'Quản lý sách (thêm, sửa, xóa, import/export)'),
  ('ORDER_MANAGE',    'Quản lý đơn hàng / hóa đơn, xác nhận thanh toán'),
  ('REVIEW_MANAGE',   'Duyệt và trả lời đánh giá'),
  ('CONTACT_MANAGE',  'Xử lý tin nhắn liên hệ'),
  ('USER_MANAGE',     'Quản lý tài khoản người dùng'),
  ('ROLE_MANAGE',     'Quản lý vai trò và quyền'),
  ('SETTINGS_MANAGE', 'Thay đổi cài đặt hệ thống'),
  ('DASHBOARD_VIEW',  'Xem trang thống kê');

-- ADMIN: toàn bộ quyền
INSERT IGNORE INTO `role_permissions` (`role_name`, `permissions_name`)
SELECT 'ADMIN', `name` FROM `permission`
WHERE `name` IN ('BOOK_MANAGE','ORDER_MANAGE','REVIEW_MANAGE','CONTACT_MANAGE',
                 'USER_MANAGE','ROLE_MANAGE','SETTINGS_MANAGE','DASHBOARD_VIEW');

-- STAFF: nghiệp vụ hằng ngày, KHÔNG quản lý tài khoản / phân quyền / cài đặt
INSERT IGNORE INTO `role_permissions` (`role_name`, `permissions_name`) VALUES
  ('STAFF', 'BOOK_MANAGE'),
  ('STAFF', 'ORDER_MANAGE'),
  ('STAFF', 'REVIEW_MANAGE'),
  ('STAFF', 'CONTACT_MANAGE'),
  ('STAFF', 'DASHBOARD_VIEW');
