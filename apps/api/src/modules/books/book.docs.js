import { jsonBody, pathParam, secured, stdResponses } from '../../docs/helpers.js';

const tags = ['Books'];
const id = pathParam('id', 'ID sách (UUID)');
const manage = { 401: 'Chưa đăng nhập (1006)', 403: 'Không có quyền BOOK_MANAGE (1007)' };
const query = (name, description, schema = { type: 'string' }) => ({ name, in: 'query', required: false, description, schema });

const listParams = [
  query('q', 'Tìm theo tên sách hoặc tác giả'),
  query('category', 'Lọc theo thể loại (khớp chính xác, không phân biệt hoa thường)'),
  query('sort', 'popular | rating | price_asc | price_desc | title_asc | title_desc', {
    type: 'string',
    default: 'popular',
  }),
  query('page', 'Trang, bắt đầu từ 0', { type: 'integer', default: 0 }),
  query('size', 'Số sách mỗi trang (1-100)', { type: 'integer', default: 12 }),
];

const bookBody = jsonBody(
  {
    title: { type: 'string', example: 'Đắc Nhân Tâm' },
    author: { type: 'string', example: 'Dale Carnegie' },
    category: { type: 'string', example: 'Sách tự lực' },
    price: { type: 'number', example: 76000 },
    stock: { type: 'integer', example: 20 },
    rating: { type: 'number', example: 4.5 },
    image: { type: 'string', example: 'https://example.com/cover.jpg' },
    description: { type: 'string', example: 'Mô tả ngắn về cuốn sách' },
  },
  ['title', 'price'],
);

const idsBody = jsonBody({ ids: { type: 'array', items: { type: 'string' } } }, ['ids']);

const fileBody = (description) => ({
  required: true,
  content: {
    'multipart/form-data': {
      schema: { type: 'object', properties: { file: { type: 'string', format: 'binary', description } }, required: ['file'] },
    },
  },
});

export const bookDocs = {
  '/books': {
    get: { tags, summary: 'Danh sách sách (phân trang, tìm kiếm, lọc, sắp xếp)', parameters: listParams, responses: stdResponses() },
    post: { tags, summary: 'Thêm sách', security: secured, requestBody: bookBody, responses: stdResponses(manage) },
  },
  '/books/categories': {
    get: { tags, summary: 'Danh sách thể loại đang có', responses: stdResponses() },
  },
  '/books/{id}': {
    get: { tags, summary: 'Chi tiết sách', parameters: [id], responses: stdResponses({ 404: 'Không tìm thấy (1012)' }) },
    put: { tags, summary: 'Sửa sách', security: secured, parameters: [id], requestBody: bookBody, responses: stdResponses(manage) },
    delete: { tags, summary: 'Xóa mềm 1 sách (chuyển vào thùng rác)', security: secured, parameters: [id], responses: stdResponses(manage) },
  },
  '/books/{id}/copy': {
    post: { tags, summary: 'Sao chép 1 sách (tên + "(Bản sao)", tồn kho = 0)', security: secured, parameters: [id], responses: stdResponses(manage) },
  },
  '/books/{id}/restore': {
    post: { tags, summary: 'Khôi phục 1 sách từ thùng rác', security: secured, parameters: [id], responses: stdResponses(manage) },
  },
  '/books/bulk-delete': {
    post: { tags, summary: 'Xóa mềm nhiều sách', security: secured, requestBody: idsBody, responses: stdResponses(manage) },
  },
  '/books/bulk-copy': {
    post: { tags, summary: 'Sao chép nhiều sách', security: secured, requestBody: idsBody, responses: stdResponses(manage) },
  },
  '/books/bulk-restore': {
    post: { tags, summary: 'Khôi phục nhiều sách', security: secured, requestBody: idsBody, responses: stdResponses(manage) },
  },
  '/books/stats': {
    get: { tags, summary: 'Thống kê nhanh: tổng số sách, sắp hết, hết hàng, giá trị tồn kho, số sách trong thùng rác', security: secured, responses: stdResponses(manage) },
  },
  '/books/trash': {
    get: { tags, summary: 'Thùng rác: sách đã xóa mềm', security: secured, parameters: listParams.slice(0, 2).concat(listParams.slice(3)), responses: stdResponses(manage) },
  },
  '/books/export': {
    get: {
      tags,
      summary: 'Export sách ra Excel / JSON / XML',
      security: secured,
      parameters: [
        query('format', 'xlsx | json | xml', { type: 'string', enum: ['xlsx', 'json', 'xml'] }),
        query('ids', 'Danh sách id cách nhau bằng dấu phẩy (bỏ trống = xuất theo bộ lọc)'),
        query('q', 'Lọc theo tên / tác giả'),
        query('category', 'Lọc theo thể loại'),
      ],
      responses: {
        ...stdResponses(manage),
        200: {
          description: 'File tải về (Excel / JSON / XML)',
          content: {
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': {
              schema: { type: 'string', format: 'binary' },
            },
            'application/json': { schema: { type: 'string', format: 'binary' } },
            'application/xml': { schema: { type: 'string', format: 'binary' } },
          },
        },
      },
    },
  },
  '/books/import/preview': {
    post: {
      tags,
      summary: 'Import bước 1: xem trước và kiểm tra lỗi từng dòng (không lưu)',
      security: secured,
      requestBody: fileBody('File .xlsx, .json hoặc .xml (tối đa 5MB, 2000 dòng)'),
      responses: stdResponses({ 400: 'File không hợp lệ (1450)', ...manage }),
    },
  },
  '/books/import': {
    post: {
      tags,
      summary: 'Import bước 2: lưu vào database (từ chối nếu còn dòng lỗi)',
      security: secured,
      requestBody: fileBody('Cùng file đã xem trước'),
      responses: stdResponses({ 400: 'File không hợp lệ (1450) / còn dòng lỗi (1451)', ...manage }),
    },
  },
  '/books/upload-image': {
    post: {
      tags,
      summary: 'Upload ảnh bìa (JPG/PNG/WEBP, tối đa 2MB)',
      security: secured,
      requestBody: fileBody('Ảnh bìa'),
      responses: stdResponses({ 400: 'Ảnh không hợp lệ (1452)', ...manage }),
    },
  },
};
