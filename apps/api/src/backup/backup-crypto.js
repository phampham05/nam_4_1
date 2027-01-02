import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import zlib from 'node:zlib';

/**
 * Định dạng file sao lưu mã hóa (.enc) - Giai đoạn 6C.
 *
 *   [ header 36 byte ][ dữ liệu đã nén gzip rồi mã hóa AES-256-GCM ][ tag 16 byte ]
 *
 * header = "NPBK" | phiên bản (1) | log2(N), r, p của scrypt | salt (16) | iv (12)
 * - Khóa 256 bit = scrypt(mật khẩu, salt): mật khẩu KHÔNG lưu ở đâu cả, mất mật khẩu = mất bản sao lưu.
 * - Header được đưa vào GCM làm AAD -> sửa header (vd: hạ tham số scrypt) cũng bị phát hiện.
 * - Tag GCM ở cuối file: sửa 1 byte bất kỳ trong file -> giải mã báo lỗi, không khôi phục dữ liệu hỏng.
 */
const MAGIC = Buffer.from('NPBK');
const VERSION = 1;
export const HEADER_SIZE = 4 + 1 + 3 + 16 + 12;
export const TAG_SIZE = 16;
export const MIN_PASSWORD_LENGTH = 12;

/** N = 2^17, r = 8: ~128 MB RAM, khoảng 0,3–1 giây mỗi lần -> dò mật khẩu rất tốn kém */
export const DEFAULT_KDF = { log2N: 17, r: 8, p: 1 };

function deriveKey(password, salt, { log2N, r, p }) {
  const N = 2 ** log2N;
  return new Promise((resolve, reject) => {
    crypto.scrypt(String(password).normalize('NFC'), salt, 32, { N, r, p, maxmem: 256 * N * r + 1024 * 1024 }, (err, key) =>
      err ? reject(err) : resolve(key),
    );
  });
}

function buildHeader(kdf, salt, iv) {
  return Buffer.concat([MAGIC, Buffer.from([VERSION, kdf.log2N, kdf.r, kdf.p]), salt, iv]);
}

export function parseHeader(header) {
  if (header.length < HEADER_SIZE || !header.subarray(0, 4).equals(MAGIC)) throw new Error('Không phải file sao lưu của PP Bookstore');
  if (header[4] !== VERSION) throw new Error(`Phiên bản file sao lưu không hỗ trợ: ${header[4]}`);
  const kdf = { log2N: header[5], r: header[6], p: header[7] };
  // Chặn tham số vô lý (file bị sửa để làm treo máy)
  if (kdf.log2N < 10 || kdf.log2N > 20 || kdf.r < 1 || kdf.r > 8 || kdf.p < 1 || kdf.p > 4) throw new Error('Tham số scrypt trong file không hợp lệ');
  return { kdf, salt: header.subarray(8, 24), iv: header.subarray(24, 36) };
}

export function assertPassword(password) {
  if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
    throw new Error(`Mật khẩu sao lưu phải dài ít nhất ${MIN_PASSWORD_LENGTH} ký tự`);
  }
}

/**
 * Nén + mã hóa `source` (async iterable các Buffer) rồi ghi ra outPath.
 * Ghi vào file tạm "<outPath>.partial", xong hết mới đổi tên -> không bao giờ để lại file .enc dở dang.
 */
export async function writeEncrypted(outPath, password, source, { kdf = DEFAULT_KDF } = {}) {
  assertPassword(password);
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const header = buildHeader(kdf, salt, iv);
  const key = await deriveKey(password, salt, kdf);

  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(header);
  const partial = `${outPath}.partial`;
  try {
    await fsp.writeFile(partial, header, { mode: 0o600 });
    await pipeline(Readable.from(source), zlib.createGzip({ level: 6 }), cipher, fs.createWriteStream(partial, { flags: 'a' }));
    await fsp.appendFile(partial, cipher.getAuthTag());
    await fsp.rename(partial, outPath);
    await fsp.chmod(outPath, 0o600);
  } catch (err) {
    await fsp.rm(partial, { force: true });
    throw err;
  } finally {
    key.fill(0);
  }
  return (await fsp.stat(outPath)).size;
}

/**
 * Giải mã + giải nén file .enc, trả về luồng dữ liệu gốc.
 * CHÚ Ý: GCM chỉ xác nhận toàn vẹn khi đọc tới byte cuối cùng (sai mật khẩu / file bị sửa -> luồng báo lỗi ở cuối).
 * Vì vậy khôi phục phải kiểm tra trọn file 1 lượt trước (verify), rồi mới ghi dữ liệu thật.
 */
export async function openEncrypted(inPath, password) {
  const { size } = await fsp.stat(inPath);
  if (size < HEADER_SIZE + TAG_SIZE) throw new Error('File sao lưu bị cắt cụt');

  const handle = await fsp.open(inPath, 'r');
  const header = Buffer.alloc(HEADER_SIZE);
  const tag = Buffer.alloc(TAG_SIZE);
  try {
    await handle.read(header, 0, HEADER_SIZE, 0);
    await handle.read(tag, 0, TAG_SIZE, size - TAG_SIZE);
  } finally {
    await handle.close();
  }

  const { kdf, salt, iv } = parseHeader(header);
  const key = await deriveKey(password, salt, kdf);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  key.fill(0);
  decipher.setAAD(header);
  decipher.setAuthTag(tag);

  const body = size - TAG_SIZE > HEADER_SIZE ? fs.createReadStream(inPath, { start: HEADER_SIZE, end: size - TAG_SIZE - 1 }) : Readable.from([]);
  const gunzip = zlib.createGunzip();
  // Lỗi giải mã (sai mật khẩu / bị sửa) được đổi thành thông báo dễ hiểu
  const fail = (err) => {
    const message = /unable to authenticate|auth/i.test(err?.message ?? '')
      ? 'Sai mật khẩu hoặc file sao lưu đã bị sửa / hỏng'
      : /incorrect header check|unexpected end|invalid/i.test(err?.message ?? '')
        ? 'Sai mật khẩu hoặc file sao lưu đã bị sửa / hỏng'
        : err?.message;
    gunzip.destroy(new Error(message));
  };
  body.on('error', fail);
  decipher.on('error', fail);
  body.pipe(decipher).pipe(gunzip);
  return gunzip;
}
