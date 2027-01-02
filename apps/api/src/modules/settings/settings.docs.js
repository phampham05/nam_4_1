import { jsonBody, secured, stdResponses } from '../../docs/helpers.js';

const tags = ['Settings'];
const manage = { 401: 'Chưa đăng nhập (1006)', 403: 'Không có quyền SETTINGS_MANAGE (1007) - chỉ ADMIN' };

export const settingsDocs = {
  '/settings/public': {
    get: { tags, summary: 'Thông tin cửa hàng công khai (tên, địa chỉ, hotline)', responses: stdResponses() },
  },
  '/settings': {
    get: { tags, summary: 'Xem cài đặt cửa hàng', security: secured, responses: stdResponses(manage) },
    put: {
      tags,
      summary: 'Cập nhật cài đặt cửa hàng (tên, địa chỉ, hotline in trên hóa đơn; bật/tắt thông báo)',
      security: secured,
      requestBody: jsonBody(
        {
          storeName: { type: 'string', example: 'PP Bookstore' },
          officeAddress: { type: 'string', nullable: true, example: 'Hà Nội' },
          supportPhone: { type: 'string', nullable: true, example: '0368619745' },
          newReview: { type: 'boolean', description: 'Hiện đánh giá mới trong "Việc cần làm" của Dashboard' },
          periodicEmail: { type: 'boolean', description: 'Giữ từ bản Java, chưa dùng (không gửi email thật)' },
          stockAlert: { type: 'boolean', description: 'Hiện cảnh báo sắp hết hàng trên Dashboard' },
          ethVndRate: { type: 'integer', example: 1000000000, description: 'Tỉ giá demo thanh toán MetaMask: 1 ETH = ? VND (7D). Không gửi -> giữ nguyên' },
        },
        ['storeName', 'newReview', 'periodicEmail', 'stockAlert'],
      ),
      responses: stdResponses({ ...manage, 400: 'Dữ liệu sai (1001)' }),
    },
  },
};
