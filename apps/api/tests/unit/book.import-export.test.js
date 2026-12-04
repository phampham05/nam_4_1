import { describe, expect, it } from 'vitest';
import { buildExportFile, normalizeRecord, parseImportFile } from '../../src/modules/books/book.import-export.js';

const books = [
  {
    id: '019df0df-1210-7197-aaf8-deda0bc1d161',
    title: 'Đắc Nhân Tâm',
    author: 'Dale Carnegie',
    category: 'Sách tự lực',
    price: 76000,
    stock: 20,
    rating: 4.9,
    image: 'https://example.com/a.jpg',
    description: 'Có ký tự đặc biệt: <b> & "nháy"',
  },
  {
    id: null,
    title: '=1+1 (thử chèn công thức Excel)',
    author: null,
    category: null,
    price: 1000,
    stock: 0,
    rating: 0,
    image: null,
    description: null,
  },
];

const errorKeyOf = async (promise) => {
  try {
    await promise;
    return 'NO_ERROR';
  } catch (err) {
    return err.errorKey;
  }
};

describe('Import / Export (unit)', () => {
  for (const format of ['json', 'xml', 'xlsx']) {
    it(`Export rồi import lại file .${format} -> giữ nguyên dữ liệu`, async () => {
      const buffer = await buildExportFile(books, format);
      const { rows } = await parseImportFile(buffer, `books.${format}`);

      expect(rows).toHaveLength(2);
      expect(String(rows[0].record.title)).toBe('Đắc Nhân Tâm');
      expect(String(rows[0].record.description)).toBe('Có ký tự đặc biệt: <b> & "nháy"');
      expect(Number(rows[0].record.price)).toBe(76000);
      // Ô trống -> không có field (để dùng mặc định / báo thiếu)
      expect(rows[1].record).not.toHaveProperty('id');
      // Chuỗi bắt đầu bằng "=" vẫn là chữ, không biến thành công thức
      expect(String(rows[1].record.title)).toBe('=1+1 (thử chèn công thức Excel)');
    });
  }

  it('Tên cột không phân biệt hoa thường, cột lạ bị bỏ qua', () => {
    expect(normalizeRecord({ Title: ' A ', PRICE: 5, hacker: 'x', Author: '' })).toEqual({ title: 'A', price: 5 });
  });

  it('Đuôi file không hỗ trợ -> 1450', async () => {
    expect(await errorKeyOf(parseImportFile(Buffer.from('a,b'), 'books.csv'))).toBe('INVALID_IMPORT_FILE');
  });

  it('JSON hỏng / file rỗng -> 1450', async () => {
    expect(await errorKeyOf(parseImportFile(Buffer.from('{oops'), 'a.json'))).toBe('INVALID_IMPORT_FILE');
    expect(await errorKeyOf(parseImportFile(Buffer.from('[]'), 'a.json'))).toBe('INVALID_IMPORT_FILE');
  });

  it('XML có DOCTYPE/ENTITY (tấn công XXE) -> bị chặn', async () => {
    const xml = '<?xml version="1.0"?><!DOCTYPE x [<!ENTITY e SYSTEM "file:///etc/passwd">]><books><book><title>&e;</title></book></books>';
    expect(await errorKeyOf(parseImportFile(Buffer.from(xml), 'a.xml'))).toBe('INVALID_IMPORT_FILE');
  });
});
