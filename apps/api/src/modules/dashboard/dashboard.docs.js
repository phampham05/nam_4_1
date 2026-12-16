import { secured, stdResponses } from '../../docs/helpers.js';

export const dashboardDocs = {
  '/dashboard': {
    get: {
      tags: ['Dashboard'],
      summary: 'Doanh thu theo ngày/tháng, sách bán chạy, sắp hết hàng, việc cần làm',
      description:
        'Doanh thu chỉ tính đơn ĐÃ THANH TOÁN và chưa hủy, nhóm theo ngày đặt (giờ Việt Nam). ' +
        'lowStock / todos.newReviews phụ thuộc cài đặt stockAlert / newReview.',
      security: secured,
      parameters: [
        { name: 'range', in: 'query', required: false, schema: { type: 'string', enum: ['7d', '30d', '12m'], default: '30d' } },
      ],
      responses: stdResponses({ 401: 'Chưa đăng nhập (1006)', 403: 'Không có quyền DASHBOARD_VIEW (1007)' }),
    },
  },
};
