import { Router } from 'express';
import { ok } from '../../common/api-response.js';
import { Permission } from '../../common/permissions.js';
import { authenticate, authorize } from '../../middlewares/auth.js';
import { singleFile } from '../../middlewares/upload.js';
import { validateBody } from '../../middlewares/validate.js';
import { MAX_IMAGE_BYTES, saveBookImage } from './book-image.service.js';
import { bookIdsSchema, bookListQuerySchema, bookSchema, exportQuerySchema } from './book.schemas.js';
import * as bookService from './book.service.js';

export const bookRouter = Router();

// Các API quản trị: đăng nhập + có quyền BOOK_MANAGE (ADMIN, STAFF)
const canManageBooks = [authenticate, authorize(Permission.BOOK_MANAGE)];
const importFile = singleFile('file', { maxBytes: 5 * 1024 * 1024, errorKey: 'INVALID_IMPORT_FILE' });
const imageFile = singleFile('file', { maxBytes: MAX_IMAGE_BYTES, errorKey: 'INVALID_IMAGE_FILE' });

// ===== Công khai (khách xem sách) - giữ nguyên như bản Java =====

// GET /books?q=&category=&sort=popular&page=0&size=12
bookRouter.get('/', async (req, res) => {
  res.json(ok(await bookService.getBooks(bookListQuerySchema.parse(req.query))));
});

bookRouter.get('/categories', async (req, res) => {
  res.json(ok(await bookService.getCategories()));
});

// ===== Quản trị (đặt TRƯỚC /:id để không bị hiểu nhầm là id) =====

bookRouter.get('/stats', canManageBooks, async (req, res) => {
  res.json(ok(await bookService.getStats()));
});

bookRouter.get('/trash', canManageBooks, async (req, res) => {
  res.json(ok(await bookService.getDeletedBooks(bookListQuerySchema.parse(req.query))));
});

// GET /books/export?format=xlsx|json|xml&ids=a,b  (hoặc &q=...&category=...)
bookRouter.get('/export', canManageBooks, async (req, res) => {
  const file = await bookService.exportBooks(exportQuerySchema.parse(req.query));
  res.setHeader('Content-Type', file.contentType);
  res.setHeader('Content-Disposition', `attachment; filename="${file.fileName}"`);
  res.send(file.buffer);
});

bookRouter.post('/import/preview', canManageBooks, importFile, async (req, res) => {
  res.json(ok(await bookService.previewImport(req.file)));
});

bookRouter.post('/import', canManageBooks, importFile, async (req, res) => {
  res.json(ok(await bookService.commitImport(req.file)));
});

bookRouter.post('/upload-image', canManageBooks, imageFile, async (req, res) => {
  res.json(ok(await saveBookImage(req.file)));
});

bookRouter.post('/bulk-delete', canManageBooks, validateBody(bookIdsSchema), async (req, res) => {
  res.json(ok(await bookService.deleteBooks(req.body.ids)));
});

bookRouter.post('/bulk-copy', canManageBooks, validateBody(bookIdsSchema), async (req, res) => {
  res.json(ok(await bookService.copyBooks(req.body.ids)));
});

bookRouter.post('/bulk-restore', canManageBooks, validateBody(bookIdsSchema), async (req, res) => {
  res.json(ok(await bookService.restoreBooks(req.body.ids)));
});

// ===== Chi tiết (công khai) =====

bookRouter.get('/:id', async (req, res) => {
  res.json(ok(await bookService.getBook(req.params.id)));
});

// ===== Thêm / sửa / xóa / sao chép / khôi phục 1 sách =====

bookRouter.post('/', canManageBooks, validateBody(bookSchema), async (req, res) => {
  res.json(ok(await bookService.createBook(req.body)));
});

bookRouter.put('/:id', canManageBooks, validateBody(bookSchema), async (req, res) => {
  res.json(ok(await bookService.updateBook(req.params.id, req.body)));
});

bookRouter.delete('/:id', canManageBooks, async (req, res) => {
  await bookService.deleteBook(req.params.id);
  res.json(ok());
});

bookRouter.post('/:id/copy', canManageBooks, async (req, res) => {
  res.json(ok(await bookService.copyBook(req.params.id)));
});

bookRouter.post('/:id/restore', canManageBooks, async (req, res) => {
  res.json(ok(await bookService.restoreBook(req.params.id)));
});
