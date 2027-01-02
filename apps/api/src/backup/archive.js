import crypto from 'node:crypto';

/**
 * Gói nhiều file vào 1 luồng (trước khi nén + mã hóa) - Giai đoạn 6C.
 *
 *   "NPAR1" | các mục | u16 = 0 (hết)
 *   mỗi mục: u16 độ dài tên | tên (UTF-8) | các khúc dữ liệu (u32 độ dài | dữ liệu) | u32 = 0 (hết mục)
 *
 * Chia khúc nên không cần biết trước kích thước -> bản dump MySQL đi thẳng từ mysqldump vào file mã hóa,
 * KHÔNG có bản rõ nào nằm trên ổ đĩa. Mục cuối là manifest.json (kích thước + SHA-256 từng file).
 */
const MAGIC = Buffer.from('NPAR1');
const MAX_CHUNK = 1024 * 1024;
export const MANIFEST_NAME = 'manifest.json';

/** Chỉ nhận tên tương đối an toàn: chặn "../", đường dẫn tuyệt đối, "\\", ký tự NUL (chống ghi đè file ngoài thư mục) */
export function assertSafeEntryName(name) {
  const ok =
    typeof name === 'string' &&
    name.length > 0 &&
    Buffer.byteLength(name) <= 1024 &&
    !name.startsWith('/') &&
    !name.includes('\\') &&
    !name.includes('\0') &&
    name.split('/').every((part) => part !== '' && part !== '.' && part !== '..');
  if (!ok) throw new Error(`Tên file trong bản sao lưu không hợp lệ: ${JSON.stringify(name)}`);
  return name;
}

const u16 = (n) => {
  const b = Buffer.alloc(2);
  b.writeUInt16BE(n);
  return b;
};
const u32 = (n) => {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return b;
};

/**
 * entries: async iterable các { name, source } (source = async iterable Buffer).
 * meta: thông tin ghi thêm vào manifest (thời điểm tạo, tên DB...).
 * Nếu source ném lỗi (vd: mysqldump thất bại) thì cả bản sao lưu thất bại.
 */
export async function* packArchive(entries, meta = {}) {
  yield MAGIC;
  const files = [];
  for await (const { name, source } of entries) {
    assertSafeEntryName(name);
    if (name === MANIFEST_NAME) throw new Error('Tên manifest.json được dành riêng');
    const nameBuf = Buffer.from(name, 'utf8');
    yield Buffer.concat([u16(nameBuf.length), nameBuf]);
    const hash = crypto.createHash('sha256');
    let size = 0;
    for await (const raw of source) {
      const chunk = Buffer.isBuffer(raw) ? raw : Buffer.from(raw);
      for (let offset = 0; offset < chunk.length; offset += MAX_CHUNK) {
        const part = chunk.subarray(offset, offset + MAX_CHUNK);
        hash.update(part);
        size += part.length;
        yield u32(part.length);
        yield part;
      }
    }
    yield u32(0);
    files.push({ name, size, sha256: hash.digest('hex') });
  }

  const manifest = Buffer.from(JSON.stringify({ format: 'np-bookstore-backup', version: 1, ...meta, files }, null, 2));
  const manifestName = Buffer.from(MANIFEST_NAME);
  yield Buffer.concat([u16(manifestName.length), manifestName, u32(manifest.length), manifest, u32(0), u16(0)]);
}

/** Đọc từng byte theo yêu cầu từ 1 async iterable */
class ByteReader {
  constructor(iterable) {
    this.iterator = iterable[Symbol.asyncIterator]();
    this.buffer = Buffer.alloc(0);
  }

  async read(n) {
    while (this.buffer.length < n) {
      const { value, done } = await this.iterator.next();
      if (done) throw new Error('Bản sao lưu bị cắt cụt');
      this.buffer = this.buffer.length ? Buffer.concat([this.buffer, value]) : value;
    }
    const out = this.buffer.subarray(0, n);
    this.buffer = this.buffer.subarray(n);
    return out;
  }

  /** Đọc tới hết luồng (bắt buộc: lúc này GCM mới kiểm tra tag) và không được còn dữ liệu thừa */
  async finish() {
    if (this.buffer.length) throw new Error('Bản sao lưu có dữ liệu thừa');
    const { value, done } = await this.iterator.next();
    if (!done || value?.length) throw new Error('Bản sao lưu có dữ liệu thừa');
  }
}

/**
 * Tách luồng ra từng file. onEntry(name) trả về { write(chunk), close() } để nhận dữ liệu,
 * hoặc null nếu chỉ cần kiểm tra. Kết thúc: so kích thước + SHA-256 từng file với manifest.
 * Trả về manifest.
 */
export async function unpackArchive(iterable, { onEntry } = {}) {
  const reader = new ByteReader(iterable);
  if (!(await reader.read(MAGIC.length)).equals(MAGIC)) throw new Error('Nội dung bản sao lưu không đúng định dạng');

  const seen = [];
  let manifest = null;
  for (;;) {
    const nameLen = (await reader.read(2)).readUInt16BE();
    if (nameLen === 0) break;
    if (manifest) throw new Error('manifest.json phải là mục cuối cùng');
    const name = assertSafeEntryName((await reader.read(nameLen)).toString('utf8'));
    if (seen.some((f) => f.name === name)) throw new Error(`Trùng tên file trong bản sao lưu: ${name}`);

    const isManifest = name === MANIFEST_NAME;
    const sink = isManifest ? null : ((await onEntry?.(name)) ?? null);
    const hash = crypto.createHash('sha256');
    const parts = [];
    let size = 0;
    for (;;) {
      const len = (await reader.read(4)).readUInt32BE();
      if (len === 0) break;
      if (len > MAX_CHUNK) throw new Error('Khúc dữ liệu quá lớn');
      const chunk = Buffer.from(await reader.read(len));
      size += len;
      if (isManifest) {
        if (size > 10 * 1024 * 1024) throw new Error('manifest.json quá lớn');
        parts.push(chunk);
      } else {
        hash.update(chunk);
        if (sink) await sink.write(chunk);
      }
    }
    if (isManifest) {
      manifest = JSON.parse(Buffer.concat(parts).toString('utf8'));
    } else {
      if (sink) await sink.close();
      seen.push({ name, size, sha256: hash.digest('hex') });
    }
  }
  await reader.finish();

  if (!manifest || manifest.format !== 'np-bookstore-backup' || !Array.isArray(manifest.files)) {
    throw new Error('Bản sao lưu thiếu manifest.json');
  }
  const expected = JSON.stringify(manifest.files.map(({ name, size, sha256 }) => ({ name, size, sha256 })));
  if (expected !== JSON.stringify(seen)) throw new Error('Nội dung không khớp manifest (kích thước / SHA-256)');
  return manifest;
}
