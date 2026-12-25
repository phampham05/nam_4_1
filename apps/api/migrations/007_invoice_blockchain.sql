-- hóa đơn điện tử ghi lên blockchain.
-- Chỉ THÊM bảng mới, không sửa bảng cũ.
-- - pdf_file: file PDF tạo đúng lúc đơn Hoàn thành. Từ đó hóa đơn luôn trả đúng file này
--   (không tạo lại) để mã băm SHA-256 không bao giờ đổi, khớp với mã đã ghi lên blockchain.
-- - order_key = keccak256(mã đơn): khóa tra cứu trên contract InvoiceRegistry.
-- - status: PENDING (chưa ghi được lên chain, chờ thử lại) / ISSUED (đã ghi) / REVOKED (đã thu hồi).
CREATE TABLE IF NOT EXISTS `invoice_blockchain` (
  `order_id`       BINARY(16)       NOT NULL,
  `order_code`     CHAR(11)         NOT NULL,
  `order_key`      CHAR(66)         NOT NULL,
  `pdf_sha256`     CHAR(64)         NOT NULL,
  `pdf_file`       MEDIUMBLOB       NOT NULL,
  `total_amount`   BIGINT UNSIGNED  NOT NULL,
  `status`         VARCHAR(16)      NOT NULL DEFAULT 'PENDING',
  `tx_hash`        CHAR(66)         NULL,
  `block_number`   BIGINT UNSIGNED  NULL,
  `issued_at`      DATETIME(6)      NULL,
  `revoke_reason`  VARCHAR(200)     NULL,
  `revoke_tx_hash` CHAR(66)         NULL,
  `revoked_at`     DATETIME(6)      NULL,
  `revoked_by`     VARCHAR(255)     NULL,
  `last_error`     VARCHAR(255)     NULL,
  `attempts`       INT UNSIGNED     NOT NULL DEFAULT 0,
  `created_at`     DATETIME(6)      NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at`     DATETIME(6)      NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`order_id`),
  KEY `idx_invoice_bc_order_code` (`order_code`),
  KEY `idx_invoice_bc_pdf_sha256` (`pdf_sha256`),
  KEY `idx_invoice_bc_status` (`status`),
  CONSTRAINT `fk_invoice_bc_order` FOREIGN KEY (`order_id`) REFERENCES `orders` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
