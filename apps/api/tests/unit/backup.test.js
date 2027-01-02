import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { assertSafeEntryName, packArchive, unpackArchive } from '../../src/backup/archive.js';
import { HEADER_SIZE, openEncrypted, writeEncrypted } from '../../src/backup/backup-crypto.js';
import { fileSink, pruneBackups, timestampName } from '../../src/backup/files.js';
import { buildDropPrelude } from '../../src/backup/mysql-docker.js';

/** Giai đoạn 6C - định dạng file sao lưu mã hóa (không cần Docker / MySQL) */
const KDF = { log2N: 10, r: 8, p: 1 }; // tham số scrypt nhỏ cho test chạy nhanh (bản thật: 2^17)
const PASSWORD = 'mat-khau-sao-luu-123';

async function* sampleEntries() {
  yield { name: 'dump.sql', source: [Buffer.from('CREATE TABLE t (id INT);\n'), Buffer.alloc(2 * 1024 * 1024 + 7, 0x41)] };
  yield { name: 'uploads/books/a.jpg', source: [Buffer.from([1, 2, 3])] };
  yield { name: 'uploads/empty.txt', source: [] };
}

const readAll = async (file, password) => {
  const files = {};
  const manifest = await unpackArchive(await openEncrypted(file, password), {
    onEntry: (name) => ({
      write: async (chunk) => (files[name] ??= []).push(chunk),
      close: async () => (files[name] ??= []),
    }),
  });
  return { manifest, files: Object.fromEntries(Object.entries(files).map(([k, v]) => [k, Buffer.concat(v)])) };
};

describe('Sao lưu mã hóa AES-256-GCM (unit)', () => {
  let dir;
  let file;

  beforeAll(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'np-backup-'));
    file = path.join(dir, 'a.enc');
    await writeEncrypted(file, PASSWORD, packArchive(sampleEntries(), { database: 'bookstore1' }), { kdf: KDF });
  });

  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

  const tampered = (mutate) => {
    const buf = Buffer.from(fs.readFileSync(file));
    mutate(buf);
    const out = path.join(dir, `t-${Math.random()}.enc`);
    fs.writeFileSync(out, buf);
    return out;
  };

  it('Giải mã đúng mật khẩu -> nội dung giống hệt, manifest có SHA-256 từng file', async () => {
    const { manifest, files } = await readAll(file, PASSWORD);
    expect(manifest.database).toBe('bookstore1');
    expect(manifest.files.map((f) => f.name)).toEqual(['dump.sql', 'uploads/books/a.jpg', 'uploads/empty.txt']);
    expect(manifest.files[0].sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(files['dump.sql'].length).toBe(25 + 2 * 1024 * 1024 + 7);
    expect([...files['uploads/books/a.jpg']]).toEqual([1, 2, 3]);
    expect(files['uploads/empty.txt'].length).toBe(0);
  });

  it('File chỉ chủ máy đọc được (quyền 600), không chứa bản rõ', () => {
    if (process.platform !== 'win32') expect(fs.statSync(file).mode & 0o777).toBe(0o600);
    expect(fs.readFileSync(file).includes(Buffer.from('CREATE TABLE'))).toBe(false);
    expect(fs.readFileSync(file).subarray(0, 4).toString()).toBe('NPBK');
  });

  it('Sai mật khẩu -> báo lỗi', async () => {
    await expect(readAll(file, 'sai-mat-khau-123456')).rejects.toThrow('Sai mật khẩu hoặc file sao lưu đã bị sửa');
  });

  it('Sửa 1 byte dữ liệu, sửa header (salt, tham số scrypt) hoặc cắt cụt file -> đều bị phát hiện', async () => {
    const midByte = tampered((b) => (b[HEADER_SIZE + 20] ^= 1));
    const salt = tampered((b) => (b[10] ^= 1));
    const kdf = tampered((b) => (b[5] = 11));
    await expect(readAll(midByte, PASSWORD)).rejects.toThrow();
    await expect(readAll(salt, PASSWORD)).rejects.toThrow();
    await expect(readAll(kdf, PASSWORD)).rejects.toThrow();

    const cut = path.join(dir, 'cut.enc');
    fs.writeFileSync(cut, fs.readFileSync(file).subarray(0, 200));
    await expect(readAll(cut, PASSWORD)).rejects.toThrow();
  });

  it('Không phải file sao lưu / mật khẩu quá ngắn -> từ chối', async () => {
    const other = path.join(dir, 'other.enc');
    fs.writeFileSync(other, Buffer.alloc(100, 1));
    await expect(openEncrypted(other, PASSWORD)).rejects.toThrow('Không phải file sao lưu');
    await expect(writeEncrypted(path.join(dir, 'x.enc'), 'ngan', [Buffer.from('a')], { kdf: KDF })).rejects.toThrow('ít nhất 12');
    expect(fs.existsSync(path.join(dir, 'x.enc.partial'))).toBe(false);
  });

  it('Nguồn dữ liệu lỗi giữa chừng (vd: mysqldump hỏng) -> không để lại file .enc dở dang', async () => {
    async function* broken() {
      yield {
        name: 'dump.sql',
        source: (async function* () {
          yield Buffer.from('CREATE');
          throw new Error('mysqldump lỗi');
        })(),
      };
    }
    const out = path.join(dir, 'broken.enc');
    await expect(writeEncrypted(out, PASSWORD, packArchive(broken()), { kdf: KDF })).rejects.toThrow('mysqldump lỗi');
    expect(fs.existsSync(out)).toBe(false);
    expect(fs.existsSync(`${out}.partial`)).toBe(false);
  });

  it('Chặn tên file nguy hiểm khi giải nén (path traversal)', () => {
    ['../etc/passwd', '/etc/passwd', 'uploads/../../x', 'a\\b', 'a//b', 'x\0y', ''].forEach((name) =>
      expect(() => assertSafeEntryName(name)).toThrow(),
    );
    expect(assertSafeEntryName('uploads/books/anh-sach.jpg')).toBe('uploads/books/anh-sach.jpg');
    expect(() => fileSink(dir, '../ngoai.txt')).toThrow('vượt ra ngoài');
  });

  it('Giữ 7 bản mới nhất, không xóa bản "trước khi khôi phục" và file khác', async () => {
    const folder = fs.mkdtempSync(path.join(dir, 'keep-'));
    for (let day = 1; day <= 9; day += 1) fs.writeFileSync(path.join(folder, `backup-202701${String(day).padStart(2, '0')}-120000.enc`), 'x');
    fs.writeFileSync(path.join(folder, 'backup-20260101-000000-truoc-khoi-phuc.enc'), 'x');
    fs.writeFileSync(path.join(folder, 'ghi-chu.txt'), 'x');

    expect(await pruneBackups(folder, 7)).toEqual(['backup-20270102-120000.enc', 'backup-20270101-120000.enc']);
    expect(fs.readdirSync(folder)).toHaveLength(9);
    expect(timestampName(new Date(2027, 0, 2, 3, 4, 5))).toBe('backup-20270102-030405.enc');
  });

  it('Khôi phục: SQL xóa bảng / view cũ trước khi nạp, tên được bọc an toàn', () => {
    expect(buildDropPrelude([{ name: 'orders', type: 'BASE TABLE' }, { name: 'v`x', type: 'VIEW' }])).toBe(
      'SET FOREIGN_KEY_CHECKS = 0;\nDROP TABLE IF EXISTS `orders`;\nDROP VIEW IF EXISTS `v``x`;\nSET FOREIGN_KEY_CHECKS = 1;\n',
    );
  });
});
