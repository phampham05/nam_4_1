import { secured, stdResponses } from '../../docs/helpers.js';

const tags = ['Payments'];

export const paymentDocs = {
  '/payments/sepay/webhook': {
    post: {
      tags,
      summary: 'Webhook SePay: báo có tiền vào tài khoản -> tự xác nhận đơn chuyển khoản (Giai đoạn 7B)',
      description:
        'KHÔNG dùng JWT. Xác thực theo SEPAY_WEBHOOK_AUTH:\n' +
        '- hmac: header X-SePay-Timestamp (unix giây) + X-SePay-Signature: sha256=HMAC_SHA256(secret, "{timestamp}.{raw body}"), lệch giờ tối đa SEPAY_TIMESTAMP_TOLERANCE_SECONDS\n' +
        '- apikey: header Authorization: Apikey {SEPAY_WEBHOOK_SECRET}\n\n' +
        'Đúng tài khoản nhận (VIETQR_ACCOUNT_NUMBER) + nội dung có mã DH-xxxxxxxx + ĐỦ ĐÚNG số tiền -> đơn chuyển ' +
        'Đã thanh toán + Đã xác nhận. Các trường hợp khác chỉ ghi vào bảng bank_transaction để admin xử lý. ' +
        'Chống trùng theo id giao dịch SePay. Header phản hồi X-Bank-Txn-Result cho biết kết quả đối chiếu.\n\n' +
        'Thử nhanh không cần SePay: npm run sepay:simulate -- DH-XXXXXXXX <số tiền>',
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              required: ['id', 'transferType', 'transferAmount'],
              properties: {
                id: { type: 'integer', example: 92704 },
                gateway: { type: 'string', example: 'MBBank' },
                transactionDate: { type: 'string', example: '2026-12-29 14:02:37' },
                accountNumber: { type: 'string', example: '0123499999' },
                code: { type: 'string', nullable: true, example: null },
                content: { type: 'string', example: 'DHB9688D6A chuyen tien mua sach' },
                transferType: { type: 'string', enum: ['in', 'out'] },
                transferAmount: { type: 'integer', example: 231000 },
                referenceCode: { type: 'string', example: 'FT26363123456' },
              },
            },
          },
        },
      },
      responses: {
        200: { description: '{"success": true} - đã ghi nhận (kể cả giao dịch không khớp đơn / gửi trùng)' },
        400: { description: '{"success": false} - dữ liệu sai định dạng' },
        401: { description: '{"success": false} - sai chữ ký / API Key / timestamp quá hạn' },
        503: { description: '{"success": false} - chưa cấu hình SEPAY_WEBHOOK_SECRET' },
      },
    },
  },
  '/payments/admin/bank-transactions': {
    get: {
      tags,
      summary: 'Danh sách giao dịch ngân hàng SePay báo về (quyền ORDER_MANAGE)',
      security: secured,
      parameters: [
        {
          name: 'result',
          in: 'query',
          schema: {
            type: 'string',
            enum: ['MATCHED', 'AMOUNT_MISMATCH', 'ORDER_NOT_FOUND', 'NO_ORDER_CODE', 'AMBIGUOUS_ORDER', 'ALREADY_PAID', 'ORDER_CLOSED', 'WRONG_ACCOUNT', 'OUTGOING'],
          },
        },
        { name: 'q', in: 'query', description: 'Tìm trong nội dung / mã đơn / mã tham chiếu', schema: { type: 'string' } },
        { name: 'page', in: 'query', schema: { type: 'integer', default: 0 } },
        { name: 'size', in: 'query', schema: { type: 'integer', default: 20 } },
      ],
      responses: stdResponses({ 401: 'Chưa đăng nhập', 403: 'Không có quyền ORDER_MANAGE' }),
    },
  },
};
