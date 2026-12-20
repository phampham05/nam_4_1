-- (Đã thay thế) Bản trước của file này tạo bảng contact_message và đặt điểm sao của mọi sách
-- chưa có đánh giá về 0. Hai việc đó đã bị bỏ theo quyết định ngày 2026-12-21:
--   * Trang Liên hệ chỉ hiển thị thông tin, không lưu tin nhắn vào DB.
--   * Sách chưa có đánh giá giữ nguyên điểm sao cũ.
-- File giữ lại (không làm gì) để máy nào đã chạy bản cũ vẫn khớp lịch sử migration.
-- Phần dọn dẹp / khôi phục nằm ở 006_restore_rating_drop_contact.sql.
SELECT 1;
