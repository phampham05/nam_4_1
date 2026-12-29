import { jsonBody, pathParam, secured, stdResponses } from '../../docs/helpers.js';

const publicTags = ['Invoices - xác thực công khai (Blockchain)'];
const adminTags = ['Orders (Admin)'];
const id = pathParam('id', 'ID đơn hàng (UUID)');
const manage = { 401: 'Chưa đăng nhập (1006)', 403: 'Không có quyền ORDER_MANAGE (1007)', 404: 'Không tìm thấy đơn (1015)' };
const chainDown = { 503: 'Chain chưa cấu hình (1501) / chain tắt (1502) / chưa deploy contract (1503) / sai ví (1504)' };

export const invoiceDocs = {
  '/invoices/verify/{code}': {
    get: {
      tags: publicTags,
      summary: 'Tra cứu hóa đơn theo mã đơn (đọc trực tiếp từ blockchain, KHÔNG cần đăng nhập)',
      description:
        'status: ISSUED (đã ghi lên chain, còn hiệu lực) | REVOKED (đã thu hồi) | PENDING (cửa hàng chưa ghi lên chain) | NOT_FOUND. ' +
        'Không trả thông tin cá nhân của khách. Giới hạn 60 request/phút/IP.',
      parameters: [pathParam('code', 'Mã đơn, vd: DH-1A2B3C4D')],
      responses: stdResponses({ 400: 'Sai định dạng mã đơn (1001)', 429: 'Gọi quá nhiều (1429)', ...chainDown }),
    },
  },
  '/invoices/verify': {
    post: {
      tags: publicTags,
      summary: 'Xác thực file PDF hóa đơn bằng mã băm SHA-256 (KHÔNG cần đăng nhập)',
      description:
        'Trình duyệt tự băm SHA-256 file PDF rồi chỉ gửi mã băm (file không rời máy người dùng). ' +
        'Có orderCode -> đối chiếu đúng hóa đơn đó trên contract; không có -> tìm mã đơn theo mã băm. ' +
        'status: VALID | REVOKED | HASH_MISMATCH (file đã bị sửa / không phải bản gốc) | PENDING | NOT_FOUND. ' +
        'Thử nhanh bằng Terminal: shasum -a 256 hoa-don-DH-xxxx.pdf',
      requestBody: jsonBody(
        {
          orderCode: { type: 'string', example: 'DH-1A2B3C4D', description: 'Không bắt buộc' },
          pdfSha256: { type: 'string', example: 'a3f1…(64 ký tự hex)' },
        },
        ['pdfSha256'],
      ),
      responses: stdResponses({ 400: 'Sai mã băm / mã đơn (1001)', 429: 'Gọi quá nhiều (1429)', ...chainDown }),
    },
  },
  '/orders/admin/{id}/blockchain': {
    get: {
      tags: adminTags,
      summary: 'Trạng thái hóa đơn trên blockchain của 1 đơn (+ các nút được phép: canIssue / canRetry / canRevoke)',
      security: secured,
      parameters: [id],
      responses: stdResponses(manage),
    },
  },
  '/orders/admin/{id}/blockchain/issue': {
    post: {
      tags: adminTags,
      summary: 'Phát hành lên chain (đơn hoàn thành trước đây) hoặc Thử lại (hóa đơn đang PENDING)',
      description:
        'Chỉ đơn COMPLETED. Ghi thất bại (chain tắt...) vẫn trả 200, xem invoice.lastError và bấm thử lại sau. ' +
        'Hóa đơn đã ghi rồi -> không làm gì thêm.',
      security: secured,
      parameters: [id],
      responses: stdResponses({ ...manage, 400: 'Đơn chưa hoàn thành (1461)' }),
    },
  },
  '/orders/admin/{id}/blockchain/revoke': {
    post: {
      tags: adminTags,
      summary: 'Thu hồi hóa đơn (trả hàng / hoàn tiền) - ghi thêm giao dịch thu hồi, KHÔNG đổi trạng thái đơn',
      description:
        'CHỈ ADMIN (quyền INVOICE_REVOKE - least privilege, STAFF bị 403). ' +
        'Lý do được ghi CÔNG KHAI lên blockchain: không ghi tên, SĐT, địa chỉ của khách. Tối đa 200 byte.',
      security: secured,
      parameters: [id],
      requestBody: jsonBody({ reason: { type: 'string', example: 'Khách trả hàng, đã hoàn tiền' } }, ['reason']),
      responses: stdResponses({
        ...manage,
        400: 'Thiếu / quá dài lý do (1001) / chưa ghi lên chain (1462) / đã thu hồi (1463)',
        ...chainDown,
      }),
    },
  },
};
