-- Giai đoạn 6 - nguyên tắc ĐẶC QUYỀN TỐI THIỂU (least privilege):
-- thu hồi hóa đơn trên blockchain là thao tác KHÔNG hoàn tác được -> tách thành quyền riêng, chỉ ADMIN có.
-- STAFF vẫn có ORDER_MANAGE (xem / xử lý đơn, phát hành, thử lại) nhưng không thu hồi được.
INSERT IGNORE INTO `permission` (`name`, `description`) VALUES
  ('INVOICE_REVOKE', 'Thu hồi hóa đơn điện tử đã ghi lên blockchain');

INSERT IGNORE INTO `role_permissions` (`role_name`, `permissions_name`) VALUES
  ('ADMIN', 'INVOICE_REVOKE');
