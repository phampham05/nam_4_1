-- Khôi phục sau bản cũ của migration 005 (quyết định ngày 2026-12-21).
--
-- 1) Điểm sao: sách CHƯA có đánh giá đang hiện -> trả lại điểm gốc trong database/bookstore.sql.
--    Sách đã có đánh giá đang hiện -> điểm = trung bình các đánh giá đó (quy tắc của 3B).
--    Nếu máy chưa từng chạy bản cũ của 005 thì bước này không làm thay đổi gì với sách gốc.
--    Sách bạn tự thêm sau này (không có trong file gốc) không có điểm gốc để khôi phục -> giữ nguyên.
CREATE TEMPORARY TABLE seed_book_rating (id BINARY(16) PRIMARY KEY, rating DOUBLE NOT NULL);
INSERT INTO seed_book_rating (id, rating) VALUES
  (0x019df0df12107197aaf8deda0bc1d161, 4.9),
  (0x019df0e409f170269e05d46e851bcb6a, 5),
  (0x019df0e528e073f095b7e323701b6c1e, 5),
  (0x019df0e7129e721db6e7932311dd9c1f, 4.5),
  (0x019df0e8084e716c821b1c75a7ad1570, 4.9),
  (0x019df0e9075472a5b658b278349afc48, 5),
  (0x019df0ee8bba72eabdea11d49ce98054, 5),
  (0x019df0f33a917091838790aabc35b3b3, 5),
  (0x019df0f4430172aa9a0a0a4421aeccaf, 5),
  (0x019df0f52fa8735580e06743a8a5a1e9, 5),
  (0x019df0f662ec738b8ad9a370fa14ef64, 5),
  (0x019df0fcc5dd7262a5992ee74361c76d, 5),
  (0x019df0fdb5c472fdbf2ce578a43fff57, 5),
  (0x019df0ffd6e972c5b204c8ff7b7b2805, 5),
  (0x019df10106987213bd8c0e8097f366e9, 5),
  (0x019df103d45e73b1ac1c4aa1b8dd70c8, 5),
  (0x019df104cb2370499d34e37d90aaa08c, 5),
  (0x019df1065ced71ccb9a0a7a675e980ec, 5),
  (0x019df5c11a3e73bebb6a70f02d024ba4, 5);

UPDATE book b
JOIN seed_book_rating s ON s.id = b.id
SET b.rating = s.rating
WHERE NOT EXISTS (SELECT 1 FROM review r WHERE r.book_id = b.id AND r.status = 'APPROVED');

UPDATE book b
JOIN (SELECT book_id, ROUND(AVG(rating), 1) AS avg_rating FROM review WHERE status = 'APPROVED' GROUP BY book_id) r
  ON r.book_id = b.id
SET b.rating = r.avg_rating;

DROP TEMPORARY TABLE seed_book_rating;

-- 2) Trang Liên hệ chỉ hiển thị thông tin -> bỏ bảng tin nhắn do bản cũ của 005 tạo (nếu có).
DROP TABLE IF EXISTS contact_message;
