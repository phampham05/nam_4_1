-- Thanh toán bằng ETH qua ví MetaMask (smart contract OrderPayment, chain Anvil local).
-- Chỉ THÊM: 1 cột mới cho system_settings + 1 bảng mới. orders.payment_method là VARCHAR(32) nên nhận thêm
-- giá trị 'CRYPTO_ETH' mà không cần sửa bảng.

-- Tỉ giá demo: 1 ETH = ? VND (admin sửa ở trang Cài đặt). Mặc định 1.000.000.000 -> 1 VND = 1e9 wei.
ALTER TABLE `system_settings` ADD COLUMN `eth_vnd_rate` BIGINT UNSIGNED NOT NULL DEFAULT 1000000000;

-- Mỗi đơn CRYPTO_ETH có đúng 1 dòng: báo giá gần nhất + trạng thái tiền trên contract.
-- status: QUOTED (đã báo giá) / HELD (khách đã trả, contract đang giữ) / RELEASED (đơn hoàn thành, đã giải ngân)
--         / REFUNDED (đã hoàn tiền về ví khách)
-- amount_wei lưu dạng chuỗi số (wei vượt giới hạn BIGINT).
CREATE TABLE IF NOT EXISTS `crypto_payment` (
  `order_id`          BINARY(16)     NOT NULL,
  `order_key`         CHAR(66)       NOT NULL,
  `chain_id`          INT UNSIGNED   NOT NULL,
  `contract_address`  CHAR(42)       NOT NULL,
  `status`            VARCHAR(16)    NOT NULL,
  `eth_vnd_rate`      BIGINT UNSIGNED NOT NULL,
  `amount_wei`        VARCHAR(40)    NOT NULL,
  `payer_address`     CHAR(42)       NULL,
  `quote_expires_at`  DATETIME       NULL,
  `pay_tx_hash`       CHAR(66)       NULL,
  `paid_at`           DATETIME       NULL,
  `release_tx_hash`   CHAR(66)       NULL,
  `refund_tx_hash`    CHAR(66)       NULL,
  `refund_reason`     VARCHAR(200)   NULL,
  `last_error`        VARCHAR(255)   NULL,
  `created_at`        DATETIME(6)    NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at`        DATETIME(6)    NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`order_id`),
  UNIQUE KEY `uq_crypto_payment_order_key` (`order_key`),
  UNIQUE KEY `uq_crypto_payment_pay_tx` (`pay_tx_hash`),
  KEY `idx_crypto_payment_status` (`status`),
  CONSTRAINT `fk_crypto_payment_order` FOREIGN KEY (`order_id`) REFERENCES `orders` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
