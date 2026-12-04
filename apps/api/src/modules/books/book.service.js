import { AppError } from '../../common/errors/app-error.js';
import { pool, withTransaction } from '../../config/database.js';
import * as repo from './book.repository.js';
import { buildExportFile, EXPORT_FORMATS, parseImportFile } from './book.import-export.js';
import { bookImportRowSchema, isUuid } from './book.schemas.js';

const COPY_SUFFIX = ' (Bản sao)';

/** Định dạng trang giống BookPageResponse.java */
function toPage(rows, total, page, size, viewOptions) {
  return {
    content: rows.map((row) => repo.toBookView(row, viewOptions)),
    page,
    size,
    totalElements: total,
    totalPages: Math.ceil(total / size),
  };
}

// ----- Xem -----

export async function getBooks(query) {
  const { rows, total } = await repo.listBooks(pool, query);
  return toPage(rows, total, query.page, query.size);
}

/** Thùng rác: các sách đã xóa mềm, mới xóa nằm trên */
export async function getDeletedBooks(query) {
  const { rows, total } = await repo.listBooks(pool, { ...query, deleted: true });
  return toPage(rows, total, query.page, query.size, { includeDeletedAt: true });
}

export async function getBook(id) {
  const row = isUuid(id) ? await repo.findBookById(pool, id.toLowerCase()) : null;
  if (!row) throw new AppError('BOOK_NOT_FOUND');
  return repo.toBookView(row);
}

export function getStats() {
  return repo.getBookStats(pool);
}

export function getCategories() {
  return repo.listCategories(pool);
}

// ----- Thêm / sửa -----

export async function createBook(input) {
  const id = await repo.insertBook(pool, input);
  return getBook(id);
}

export async function updateBook(id, input) {
  const affected = isUuid(id) ? await repo.updateBook(pool, id.toLowerCase(), input) : 0;
  if (affected === 0) throw new AppError('BOOK_NOT_FOUND');
  return getBook(id);
}

// ----- Xóa mềm / khôi phục -----

export async function deleteBook(id) {
  const affected = isUuid(id) ? await repo.softDeleteBooks(pool, [id.toLowerCase()]) : 0;
  if (affected === 0) throw new AppError('BOOK_NOT_FOUND');
}

export async function deleteBooks(ids) {
  return { deleted: await repo.softDeleteBooks(pool, ids) };
}

export async function restoreBook(id) {
  const affected = isUuid(id) ? await repo.restoreBooks(pool, [id.toLowerCase()]) : 0;
  if (affected === 0) throw new AppError('BOOK_NOT_FOUND');
  return getBook(id);
}

export async function restoreBooks(ids) {
  return { restored: await repo.restoreBooks(pool, ids) };
}

// ----- Sao chép -----

/** Bản sao: tên thêm "(Bản sao)", tồn kho = 0 để tránh bán nhầm hàng chưa nhập */
function buildCopy(row) {
  const book = repo.toBookView(row);
  return {
    ...book,
    title: `${book.title ?? ''}`.slice(0, 255 - COPY_SUFFIX.length) + COPY_SUFFIX,
    stock: 0,
  };
}

export async function copyBooks(ids) {
  const newIds = await withTransaction(async (conn) => {
    const rows = await repo.findBooksByIds(conn, ids);
    const created = [];
    for (const row of rows) created.push(await repo.insertBook(conn, buildCopy(row)));
    return created;
  });
  if (newIds.length === 0) throw new AppError('BOOK_NOT_FOUND');

  const copies = await repo.findBooksByIds(pool, newIds);
  return copies.map((row) => repo.toBookView(row));
}

export async function copyBook(id) {
  if (!isUuid(id)) throw new AppError('BOOK_NOT_FOUND');
  const [copy] = await copyBooks([id.toLowerCase()]);
  return copy;
}

// ----- Export -----

export async function exportBooks({ format, ids, q, category }) {
  const rows = await repo.listBooksForExport(pool, { ids, q, category });
  const books = rows.map((row) => repo.toBookView(row));
  const { ext, contentType } = EXPORT_FORMATS[format];
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');

  return {
    buffer: await buildExportFile(books, format),
    contentType,
    fileName: `books-${stamp}.${ext}`,
  };
}

// ----- Import -----

const formatIssue = (issue) => `${issue.path.join('.') || 'row'}: ${issue.message}`;

/**
 * Kiểm tra từng dòng của file import:
 * - Có id: id phải tồn tại và chưa bị xóa -> CẬP NHẬT
 * - Không có id -> THÊM MỚI
 */
async function checkImportRows(rows) {
  const checked = rows.map(({ row, record }) => {
    const result = bookImportRowSchema.safeParse(record);
    return result.success
      ? { row, data: result.data, errors: [] }
      : { row, data: record, errors: result.error.issues.map(formatIssue) };
  });

  const ids = [...new Set(checked.filter((c) => c.errors.length === 0 && c.data.id).map((c) => c.data.id))];
  const states = await repo.findBookStates(pool, ids);
  const seen = new Set();

  for (const item of checked) {
    if (item.errors.length > 0) continue;
    const { id } = item.data;
    if (!id) {
      item.action = 'create';
      continue;
    }
    if (seen.has(id)) item.errors.push('id: Duplicate id in this file');
    else if (!states.has(id)) item.errors.push('id: Book not found');
    else if (states.get(id).deleted) item.errors.push('id: Book is in the trash, restore it first');
    else item.action = 'update';
    seen.add(id);
  }
  return checked;
}

function summarize(format, checked) {
  const valid = checked.filter((c) => c.errors.length === 0);
  return {
    format,
    total: checked.length,
    valid: valid.length,
    invalid: checked.length - valid.length,
    toCreate: valid.filter((c) => c.action === 'create').length,
    toUpdate: valid.filter((c) => c.action === 'update').length,
    rows: checked.map((c) => ({
      row: c.row,
      action: c.errors.length === 0 ? c.action : null,
      data: c.data,
      errors: c.errors,
    })),
  };
}

/** Bước 1: xem trước, KHÔNG ghi gì vào database */
export async function previewImport(file) {
  const { format, rows } = await parseImportFile(file.buffer, file.originalname);
  return summarize(format, await checkImportRows(rows));
}

/** Bước 2: lưu. Còn bất kỳ dòng lỗi nào -> từ chối cả file. Tất cả nằm trong 1 transaction. */
export async function commitImport(file) {
  const { format, rows } = await parseImportFile(file.buffer, file.originalname);
  const checked = await checkImportRows(rows);
  if (checked.some((c) => c.errors.length > 0)) throw new AppError('IMPORT_HAS_ERRORS');

  return withTransaction(async (conn) => {
    let created = 0;
    let updated = 0;
    for (const { action, data } of checked) {
      if (action === 'create') {
        await repo.insertBook(conn, data);
        created += 1;
      } else {
        await repo.updateBook(conn, data.id, data);
        updated += 1;
      }
    }
    return { format, created, updated };
  });
}
