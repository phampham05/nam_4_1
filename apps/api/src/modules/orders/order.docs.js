import { jsonBody, pathParam, secured, stdResponses } from '../../docs/helpers.js';

const tags = ['Orders'];
const adminTags = ['Orders (Admin)'];
const id = pathParam('id', 'ID đơn hàng (UUID)');
const auth = { 401: 'Chưa đăng nhập (1006)' };
const manage = { ...auth, 403: 'Không có quyền ORDER_MANAGE (1007)' };
const notFound = { 404: 'Không tìm thấy đơn (1015) - kể cả khi đơn là của người khác' };
const query = (name, description, schema = { type: 'string' }) => ({ name, in: 'query', required: false, description, schema });
const download = query('download', '1 = tải file về; bỏ trống = xem trực tiếp trên trình duyệt');
const pdf = (extra) => ({
  ...stdResponses(extra),
  200: { description: 'File PDF hóa đơn', content: { 'application/pdf': { schema: { type: 'string', format: 'binary' } } } },
});

export const orderDocs = {
  '/orders': {
    get: { tags, summary: 'Đơn hàng của tôi (mới nhất trước)', security: secured, responses: stdResponses(auth) },
    post: {
      tags,
      summary: 'Đặt hàng từ giỏ hàng (trừ tồn kho ngay, xóa giỏ)',
      description:
        'paymentMethod: COD (mặc định) hoặc BANK_TRANSFER. Chuyển khoản -> trả về paymentSession.qrUrl (ảnh VietQR, ' +
        'nội dung chuyển khoản = mã đơn DH-xxxxxxxx). Giá lấy theo giá hiện tại của sách trên hệ thống.',
      security: secured,
      requestBody: jsonBody(
        {
          phone: { type: 'string', example: '0912345678' },
          address: { type: 'string', example: '123 Nguyễn Trãi, Quận 1, TP.HCM' },
          paymentMethod: { type: 'string', enum: ['COD', 'BANK_TRANSFER'], example: 'COD' },
          latitude: { type: 'number', nullable: true },
          longitude: { type: 'number', nullable: true },
        },
        ['phone', 'address'],
      ),
      responses: stdResponses({ ...auth, 400: 'Giỏ trống (1013) / hết hàng (1011) / sai phương thức (1016) / sai SĐT, địa chỉ (1001)' }),
    },
  },
  '/orders/{id}': {
    get: { tags, summary: 'Chi tiết 1 đơn của tôi', security: secured, parameters: [id], responses: stdResponses({ ...auth, ...notFound }) },
  },
  '/orders/{id}/payment-session': {
    get: {
      tags,
      summary: 'Lấy mã QR chuyển khoản còn hạn (hết hạn -> tạo mã mới)',
      security: secured,
      parameters: [id],
      responses: stdResponses({ ...auth, ...notFound }),
    },
  },
  '/orders/{id}/crypto/quote': {
    post: {
      tags,
      summary: 'Báo giá thanh toán ETH (MetaMask) - server ký báo giá ECDSA, trả về giao dịch payOrder để ví gửi (7D)',
      description:
        'Chỉ đơn CRYPTO_ETH đang chờ thanh toán. Số wei = tổng tiền VND x 1e18 / tỉ giá trong Cài đặt (làm tròn lên). ' +
        'Báo giá gắn với chain, contract, đơn, ví khách, số tiền và hạn (PAYMENT_SESSION_MINUTES phút).',
      security: secured,
      parameters: [id],
      requestBody: jsonBody({ payer: { type: 'string', example: '0x70997970C51812dc3A010C7d01b50e0d17dc79C8' } }, ['payer']),
      responses: stdResponses({ ...auth, ...notFound, 400: 'Đơn không trả bằng ETH được lúc này (1702)', 503: 'Chưa cấu hình PAYMENT_CONTRACT_ADDRESS (1701)' }),
    },
  },
  '/orders/{id}/crypto/confirm': {
    post: {
      tags,
      summary: 'Kiểm tra thanh toán ETH trên chain -> đã trả thì đơn chuyển Đã thanh toán + Đã xác nhận (7D)',
      security: secured,
      parameters: [id],
      responses: stdResponses({ ...auth, ...notFound, 409: 'Chưa thấy thanh toán trên chain (1703)' }),
    },
  },
  '/orders/{id}/cancel': {
    post: {
      tags,
      summary: 'Hủy đơn (khi đơn chưa giao) - hoàn lại tồn kho',
      security: secured,
      parameters: [id],
      responses: stdResponses({ ...auth, ...notFound, 400: 'Đơn đang giao / đã xong không hủy được (1028)' }),
    },
  },
  '/orders/{id}/invoice': {
    get: { tags, summary: 'Hóa đơn PDF của đơn của tôi', security: secured, parameters: [id, download], responses: pdf({ ...auth, ...notFound }) },
  },
  '/orders/admin': {
    get: {
      tags: adminTags,
      summary: 'Danh sách đơn (lọc + phân trang)',
      security: secured,
      parameters: [
        query('q', 'Tìm theo mã đơn (DH-xxxx), email, tên khách, số điện thoại'),
        query('status', 'PENDING | PENDING_PAYMENT | CONFIRMED | SHIPPING | COMPLETED | CANCELLED'),
        query('paymentStatus', 'UNPAID | PENDING | PAID | FAILED | REFUNDED'),
        query('paymentMethod', 'COD | BANK_TRANSFER | ONLINE (dữ liệu cũ)'),
        query('page', 'Trang, bắt đầu từ 0', { type: 'integer', default: 0 }),
        query('size', 'Số đơn mỗi trang (1-100)', { type: 'integer', default: 10 }),
      ],
      responses: stdResponses(manage),
    },
  },
  '/orders/admin/stats': {
    get: { tags: adminTags, summary: 'Số liệu nhanh: đơn chờ xử lý, chờ chuyển khoản, đang giao, doanh thu', security: secured, responses: stdResponses(manage) },
  },
  '/orders/admin/{id}': {
    get: { tags: adminTags, summary: 'Chi tiết đơn (bất kỳ khách nào)', security: secured, parameters: [id], responses: stdResponses({ ...manage, ...notFound }) },
  },
  '/orders/admin/{id}/status': {
    patch: {
      tags: adminTags,
      summary: 'Đổi trạng thái đơn (không được nhảy cóc)',
      description:
        'PENDING/PENDING_PAYMENT -> CONFIRMED | CANCELLED; CONFIRMED -> SHIPPING | CANCELLED; SHIPPING -> COMPLETED. ' +
        'Đơn chuyển khoản phải xác nhận đã nhận tiền trước khi CONFIRMED. Hủy -> hoàn kho. COD hoàn thành -> tự đánh dấu đã thu tiền.',
      security: secured,
      parameters: [id],
      requestBody: jsonBody({ status: { type: 'string', example: 'CONFIRMED' } }, ['status']),
      responses: stdResponses({ ...manage, ...notFound, 400: 'Sai trạng thái (1029) / không được chuyển (1030)' }),
    },
  },
  '/orders/admin/{id}/crypto/sync': {
    post: {
      tags,
      summary: 'Đồng bộ thanh toán ETH với contract: ghi nhận thanh toán còn thiếu, làm lại giải ngân / hoàn tiền bị lỗi (7D)',
      security: secured,
      parameters: [id],
      responses: stdResponses({ ...auth, ...notFound }),
    },
  },
  '/orders/admin/{id}/confirm-payment': {
    post: {
      tags: adminTags,
      summary: 'Xác nhận đã nhận tiền chuyển khoản (sau khi đối chiếu sao kê)',
      security: secured,
      parameters: [id],
      responses: stdResponses({ ...manage, ...notFound, 400: 'Đã thanh toán (1017) / không phải chuyển khoản (1018) / đơn đã hủy (1030)' }),
    },
  },
  '/orders/admin/{id}/invoice': {
    get: { tags: adminTags, summary: 'Hóa đơn PDF (bất kỳ đơn nào)', security: secured, parameters: [id, download], responses: pdf({ ...manage, ...notFound }) },
  },
};
