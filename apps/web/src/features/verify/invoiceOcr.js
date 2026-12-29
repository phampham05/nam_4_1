/**
 * AI nhận dạng chữ (OCR) bằng Tesseract.js: đọc mã đơn + tổng tiền từ ẢNH CHỤP hóa đơn.
 * - Chạy ngay trong trình duyệt (WebAssembly), ảnh không gửi lên server.
 * - Mã chạy (worker + lõi WebAssembly) được TỰ HOST ở /tesseract (scripts/copy-tesseract.mjs), không tải từ CDN.
 *   Chỉ mô hình tiếng Việt (dữ liệu) tải từ cdn.jsdelivr.net lần đầu, các lần sau dùng bộ nhớ đệm.
 * - OCR có thể đọc sai -> người dùng xem lại / sửa kết quả trước khi đối chiếu.
 */

/** Bỏ dấu tiếng Việt + viết hoa: "Tổng cộng: 796.000 đ" -> "TONG CONG: 796.000 D" */
export function normalizeOcrText(text) {
  return String(text ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toUpperCase();
}

// OCR hay nhầm chữ O với số 0, chữ I / L với số 1 (mã đơn chỉ gồm 0-9 và A-F)
const FIX_HEX = { O: '0', Q: '0', I: '1', L: '1' };

/** Tìm mã đơn dạng DH-1A2B3C4D (chấp nhận OCR đọc thiếu gạch / thừa khoảng trắng) */
export function extractOrderCode(text) {
  const normalized = normalizeOcrText(text);
  const pattern = /D\s?H\s*[-–—_.:]?\s*([0-9A-FOQIL]{8})(?![0-9A-Z])/g;
  for (const match of normalized.matchAll(pattern)) {
    const hex = match[1].replace(/[OQIL]/g, (ch) => FIX_HEX[ch]);
    if (/^[0-9A-F]{8}$/.test(hex)) return `DH-${hex}`;
  }
  return null;
}

/** Số tiền dạng 796.000 / 796,000 / 796 000 / 796000 -> 796000 */
const MONEY = /(\d{1,3}(?:[.,\s]\d{3})+|\d{4,})(?:\s*(?:D|VND|VNĐ|₫))?/g;
const toNumber = (raw) => Number(raw.replace(/\D/g, ''));

/** Tìm tổng tiền: ưu tiên số trên dòng "TỔNG CỘNG", không có thì lấy số tiền lớn nhất có chữ "đ" */
export function extractTotal(text) {
  const lines = normalizeOcrText(text).split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    if (!/T[O0]NG\s*C[O0]NG/.test(lines[i])) continue;
    for (const line of [lines[i], lines[i + 1] ?? '']) {
      const amounts = [...line.matchAll(MONEY)].map((m) => toNumber(m[1])).filter((n) => n > 0);
      if (amounts.length) return amounts[amounts.length - 1];
    }
  }
  const withCurrency = [...normalizeOcrText(text).matchAll(/(\d{1,3}(?:[.,\s]\d{3})+|\d{4,})\s*(?:D|VND|₫)(?![A-Z])/g)].map((m) =>
    toNumber(m[1]),
  );
  return withCurrency.length ? Math.max(...withCurrency) : null;
}

export function parseInvoiceText(text) {
  return { orderCode: extractOrderCode(text), total: extractTotal(text) };
}

/**
 * Nhận dạng ảnh hóa đơn. onProgress(0..1) để hiện thanh tiến trình.
 * Import động: chỉ tải thư viện Tesseract khi người dùng thật sự chọn ảnh.
 */
export async function recognizeInvoiceImage(file, onProgress = () => {}) {
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker('vie', 1, {
    workerPath: '/tesseract/worker.min.js',
    corePath: '/tesseract/core', // thư mục: Tesseract tự chọn bản lõi hợp với trình duyệt (SIMD / LSTM)
    workerBlobURL: false, // tạo worker trực tiếp từ file cùng origin -> hợp với CSP worker-src 'self'
    logger: (message) => {
      if (message.status === 'recognizing text') onProgress(message.progress);
    },
  });
  try {
    const { data } = await worker.recognize(file);
    return { text: data.text, ...parseInvoiceText(data.text) };
  } finally {
    await worker.terminate();
  }
}
