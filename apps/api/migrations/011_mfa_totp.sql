-- Giai đoạn 6B - Xác thực 2 lớp (2FA) bằng ứng dụng Google Authenticator (TOTP, RFC 6238).
-- Chỉ THÊM 2 bảng mới. Cột cũ user.two_factor_enabled (từ bản Java) được server cập nhật theo bảng user_mfa,
-- người dùng KHÔNG tự sửa được cột này nữa.

-- Mỗi tài khoản tối đa 1 dòng.
-- secret_enc / pending_secret_enc: khóa bí mật TOTP đã mã hóa AES-256-GCM (không lưu bản rõ).
-- pending_secret_enc: khóa vừa tạo khi bắt đầu cài, chỉ chuyển sang secret_enc khi người dùng nhập đúng mã 6 số.
-- last_used_step: bước thời gian (30 giây) của mã đúng gần nhất -> chặn dùng lại 1 mã (replay).
-- failed_attempts / locked_until: nhập sai 5 lần liên tiếp -> khóa nhập mã 15 phút (chống dò mã).
CREATE TABLE IF NOT EXISTS `user_mfa` (
  `user_id`            VARCHAR(255) NOT NULL,
  `secret_enc`         VARCHAR(255) NULL,
  `pending_secret_enc` VARCHAR(255) NULL,
  `enabled_at`         DATETIME(6)  NULL,
  `last_used_step`     BIGINT       NULL,
  `failed_attempts`    INT UNSIGNED NOT NULL DEFAULT 0,
  `locked_until`       DATETIME(6)  NULL,
  `updated_at`         DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`user_id`),
  CONSTRAINT `fk_user_mfa_user` FOREIGN KEY (`user_id`) REFERENCES `user` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- 10 mã dự phòng dùng một lần (khi mất điện thoại). Chỉ lưu HMAC-SHA256 của mã, không lưu mã gốc.
CREATE TABLE IF NOT EXISTS `mfa_recovery_code` (
  `id`         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id`    VARCHAR(255)    NOT NULL,
  `code_hash`  CHAR(64)        NOT NULL,
  `used_at`    DATETIME(6)     NULL,
  `created_at` DATETIME(6)     NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_mfa_recovery_code` (`user_id`, `code_hash`),
  CONSTRAINT `fk_mfa_recovery_user` FOREIGN KEY (`user_id`) REFERENCES `user` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
