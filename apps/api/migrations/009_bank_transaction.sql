-- Giai đoạn 7B - tự xác nhận chuyển khoản VietQR qua webhook của SePay.
-- Chỉ THÊM bảng mới, không sửa bảng cũ.
-- Mỗi dòng = 1 giao dịch ngân hàng SePay báo về (kể cả giao dịch không khớp đơn nào) -> admin đối chiếu, xử lý tay.
-- - provider_txn_id: id giao dịch của SePay, KHÔNG ĐỔI khi SePay gửi lại -> UNIQUE để chống xử lý trùng.
-- - result: MATCHED (đã xác nhận đơn) / AMOUNT_MISMATCH / ORDER_NOT_FOUND / NO_ORDER_CODE / AMBIGUOUS_ORDER
--           / ALREADY_PAID / ORDER_CLOSED / WRONG_ACCOUNT / OUTGOING
-- - transaction_time: giờ Việt Nam do ngân hàng ghi (SePay gửi dạng 'YYYY-MM-DD HH:mm:ss').
CREATE TABLE IF NOT EXISTS `bank_transaction` (
  `id`               BIGINT UNSIGNED  NOT NULL AUTO_INCREMENT,
  `provider`         VARCHAR(16)      NOT NULL,
  `provider_txn_id`  VARCHAR(64)      NOT NULL,
  `gateway`          VARCHAR(100)     NULL,
  `account_number`   VARCHAR(32)      NULL,
  `transfer_type`    VARCHAR(8)       NOT NULL,
  `amount`           BIGINT UNSIGNED  NOT NULL,
  `content`          VARCHAR(500)     NULL,
  `reference_code`   VARCHAR(100)     NULL,
  `transaction_time` DATETIME         NULL,
  `order_id`         BINARY(16)       NULL,
  `order_code`       CHAR(11)         NULL,
  `result`           VARCHAR(24)      NOT NULL,
  `payload`          JSON             NULL,
  `received_at`      DATETIME(6)      NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_bank_txn_provider_id` (`provider`, `provider_txn_id`),
  KEY `idx_bank_txn_order` (`order_id`),
  KEY `idx_bank_txn_result` (`result`),
  KEY `idx_bank_txn_received` (`received_at`),
  CONSTRAINT `fk_bank_txn_order` FOREIGN KEY (`order_id`) REFERENCES `orders` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
