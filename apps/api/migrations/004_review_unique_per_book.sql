-- Giai đoạn 3B: mỗi khách chỉ được đánh giá 1 lần cho mỗi cuốn sách.
-- Chỉ THÊM 1 chỉ mục duy nhất (không sửa / xóa dữ liệu cũ). Ứng dụng cũng kiểm tra trước,
-- chỉ mục này chặn trường hợp 2 yêu cầu gửi cùng lúc (race condition).
CREATE UNIQUE INDEX uk_review_book_user ON review (book_id, user_id);
