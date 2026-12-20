-- Tin nhắn từ trang Liên hệ
CREATE TABLE IF NOT EXISTS contact_message (
  id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  full_name VARCHAR(100) NOT NULL,
  email VARCHAR(150) NOT NULL,
  phone VARCHAR(20) NOT NULL,
  content VARCHAR(2000) NOT NULL,
  status VARCHAR(10) NOT NULL DEFAULT 'NEW',
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Điểm sao chỉ tính từ đánh giá thật (thay điểm nhập sẵn)
UPDATE book b SET b.rating = COALESCE(
  (SELECT ROUND(AVG(r.rating), 1) FROM review r WHERE r.book_id = b.id AND r.status = 'APPROVED'), 0);
