-- Giai đoạn 1B: bảng lưu refresh token (chỉ lưu bản băm SHA-256, không lưu token gốc)
-- Chỉ THÊM bảng mới, không sửa bảng cũ.
CREATE TABLE IF NOT EXISTS `refresh_token` (
  `id`          CHAR(36)     NOT NULL,
  `user_id`     VARCHAR(255) NOT NULL,
  `token_hash`  CHAR(64)     NOT NULL,
  `expires_at`  DATETIME(6)  NOT NULL,
  `revoked_at`  DATETIME(6)  NULL,
  `replaced_by` CHAR(36)     NULL,
  `user_agent`  VARCHAR(255) NULL,
  `created_at`  DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_refresh_token_hash` (`token_hash`),
  KEY `idx_refresh_token_user` (`user_id`),
  CONSTRAINT `fk_refresh_token_user` FOREIGN KEY (`user_id`) REFERENCES `user` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
