-- Giai đoạn 2: thêm mô tả sách và cột xóa mềm (deleted_at).
-- Chỉ THÊM cột mới (cho phép NULL), không sửa hay xóa cột/dữ liệu cũ.
-- deleted_at = NULL  -> sách đang bán
-- deleted_at có giá trị -> sách đã bị xóa mềm (nằm trong "Thùng rác", có thể khôi phục)
ALTER TABLE `book`
  ADD COLUMN `description` TEXT NULL AFTER `title`,
  ADD COLUMN `deleted_at` DATETIME(6) NULL,
  ADD INDEX `idx_book_deleted_at` (`deleted_at`);
