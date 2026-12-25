import fs from 'node:fs/promises';
import path from 'node:path';
import { PDFDocument, rgb } from 'pdf-lib';
import QRCode from 'qrcode';
import { API_ROOT } from '../../config/env.js';
import {
  formatDateTime,
  formatMoney,
  ORDER_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
} from './invoice-labels.js';

/**
 * Tạo hóa đơn PDF bằng pdf-lib (thuần JavaScript, không cần trình duyệt).
 *
 * - Font DejaVu Sans (assets/fonts) để in được tiếng Việt có dấu.
 * - KẾT QUẢ CỐ ĐỊNH (deterministic): cùng 1 đơn hàng -> cùng 1 file, giống nhau từng byte.
 *   Ngày tạo file = ngày đặt hàng, tên font cố định, không dùng số ngẫu nhiên.
 *   => Giai đoạn Blockchain có thể băm SHA-256 file này để xác thực hóa đơn.
 */

const FONT_DIR = path.join(API_ROOT, 'assets', 'fonts');

const PAGE = { width: 595.28, height: 841.89, margin: 48 }; // khổ A4
const COLORS = {
  text: rgb(0.06, 0.09, 0.16),
  muted: rgb(0.39, 0.45, 0.55),
  line: rgb(0.89, 0.91, 0.94),
  headerBg: rgb(0.94, 0.96, 1),
  primary: rgb(0.15, 0.39, 0.92),
  danger: rgb(0.86, 0.15, 0.15),
};

/** Nạp font tiếng Việt. Tách riêng để unit test có thể truyền font khác vào. */
async function loadDefaultFonts(doc) {
  const { default: fontkit } = await import('@pdf-lib/fontkit');
  doc.registerFontkit(fontkit);
  const [regular, bold] = await Promise.all([
    fs.readFile(path.join(FONT_DIR, 'DejaVuSans.ttf')),
    fs.readFile(path.join(FONT_DIR, 'DejaVuSans-Bold.ttf')),
  ]);
  return {
    regular: await doc.embedFont(regular, { subset: true, customName: 'NPInvoiceSans' }),
    bold: await doc.embedFont(bold, { subset: true, customName: 'NPInvoiceSansBold' }),
  };
}

/**
 * Vẽ mã QR bằng các ô vuông vector (không dùng ảnh PNG) -> nét, nhẹ và luôn giống nhau giữa các lần tạo.
 * Các ô đen liền nhau trên cùng 1 hàng được gộp thành 1 hình chữ nhật cho file gọn hơn.
 */
export function drawQrCode(page, value, { x, y, size, color = rgb(0, 0, 0) }) {
  const qr = QRCode.create(value, { errorCorrectionLevel: 'M' });
  const count = qr.modules.size;
  const quiet = 2; // viền trắng quanh mã để máy quét dễ nhận
  const cell = size / (count + quiet * 2);
  page.drawRectangle({ x, y, width: size, height: size, color: rgb(1, 1, 1) });
  for (let row = 0; row < count; row += 1) {
    let col = 0;
    while (col < count) {
      if (!qr.modules.get(row, col)) {
        col += 1;
        continue;
      }
      const start = col;
      while (col < count && qr.modules.get(row, col)) col += 1;
      page.drawRectangle({
        x: x + (start + quiet) * cell,
        y: y + size - (row + quiet + 1) * cell,
        width: (col - start) * cell,
        height: cell,
        color,
      });
    }
  }
}

/** Cắt chữ thành nhiều dòng vừa với độ rộng cho trước */
export function wrapText(text, font, size, maxWidth) {
  const words = String(text ?? '').split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
      line = candidate;
    } else {
      if (line) lines.push(line);
      // 1 từ quá dài (vd: email) -> cắt theo ký tự
      let rest = word;
      while (font.widthOfTextAtSize(rest, size) > maxWidth && rest.length > 1) {
        let cut = rest.length - 1;
        while (cut > 1 && font.widthOfTextAtSize(rest.slice(0, cut), size) > maxWidth) cut -= 1;
        lines.push(rest.slice(0, cut));
        rest = rest.slice(cut);
      }
      line = rest;
    }
  }
  if (line) lines.push(line);
  return lines.length ? lines : [''];
}

/**
 * @param order  dữ liệu đơn (toOrderView)
 * @param store  { name, address, phone } từ system_settings
 * @param options.loadFonts  (doc) => Promise<{ regular, bold }> - mặc định dùng DejaVu Sans
 * @param options.verifyUrl  link trang xác thực -> in mã QR + link ở chân trang (hóa đơn bản chốt khi đơn hoàn thành)
 * @returns Buffer chứa file PDF
 */
export async function renderInvoicePdf(order, store, { loadFonts = loadDefaultFonts, verifyUrl } = {}) {
  const doc = await PDFDocument.create({ updateMetadata: false });
  const fonts = await loadFonts(doc);

  const issuedAt = new Date(order.createdAt);
  doc.setTitle(`Hóa đơn ${order.orderCode}`, { showInWindowTitleBar: true });
  doc.setAuthor(store.name);
  doc.setSubject(`Hóa đơn bán hàng ${order.orderCode}`);
  doc.setProducer('PP Bookstore');
  doc.setCreator('PP Bookstore API');
  doc.setCreationDate(issuedAt);
  doc.setModificationDate(issuedAt);

  const contentWidth = PAGE.width - PAGE.margin * 2;
  let page;
  let y;

  const text = (value, x, yPos, { size = 10, font = fonts.regular, color = COLORS.text, align = 'left', width } = {}) => {
    const str = String(value ?? '');
    let drawX = x;
    if (align !== 'left' && width) {
      const w = font.widthOfTextAtSize(str, size);
      drawX = align === 'right' ? x + width - w : x + (width - w) / 2;
    }
    page.drawText(str, { x: drawX, y: yPos, size, font, color });
  };
  const hr = (yPos, color = COLORS.line) =>
    page.drawLine({ start: { x: PAGE.margin, y: yPos }, end: { x: PAGE.width - PAGE.margin, y: yPos }, thickness: 0.8, color });

  const newPage = () => {
    page = doc.addPage([PAGE.width, PAGE.height]);
    y = PAGE.height - PAGE.margin;
  };

  // ---------- Đầu trang: cửa hàng + tiêu đề ----------
  newPage();
  text(store.name, PAGE.margin, y - 16, { size: 18, font: fonts.bold, color: COLORS.primary });
  let storeY = y - 32;
  for (const line of [store.address, store.phone ? `Hotline: ${store.phone}` : ''].filter(Boolean)) {
    text(line, PAGE.margin, storeY, { size: 9, color: COLORS.muted });
    storeY -= 12;
  }
  const rightX = PAGE.width - PAGE.margin - 220;
  text('HÓA ĐƠN BÁN HÀNG', rightX, y - 16, { size: 16, font: fonts.bold, align: 'right', width: 220 });
  text(`Mã đơn: ${order.orderCode}`, rightX, y - 32, { size: 10, font: fonts.bold, align: 'right', width: 220 });
  text(`Ngày đặt: ${formatDateTime(order.createdAt)}`, rightX, y - 45, { size: 9, color: COLORS.muted, align: 'right', width: 220 });
  y = Math.min(storeY, y - 58) - 10;
  hr(y);
  y -= 22;

  // ---------- Thông tin khách hàng + thanh toán (2 cột) ----------
  const colWidth = contentWidth / 2 - 12;
  const infoBlock = (title, rows, x) => {
    let rowY = y;
    text(title, x, rowY, { size: 10, font: fonts.bold, color: COLORS.primary });
    rowY -= 16;
    for (const [label, value] of rows) {
      text(label, x, rowY, { size: 8, color: COLORS.muted });
      rowY -= 11;
      for (const line of wrapText(value || '—', fonts.regular, 9.5, colWidth)) {
        text(line, x, rowY, { size: 9.5 });
        rowY -= 12;
      }
      rowY -= 4;
    }
    return rowY;
  };
  const leftEnd = infoBlock(
    'KHÁCH HÀNG',
    [
      ['Họ tên', order.customerName || order.customerEmail],
      ['Email', order.customerEmail],
      ['Số điện thoại', order.phone],
      ['Địa chỉ giao hàng', order.address],
    ],
    PAGE.margin,
  );
  const rightEnd = infoBlock(
    'THANH TOÁN',
    [
      ['Phương thức', PAYMENT_METHOD_LABELS[order.paymentMethod] ?? order.paymentMethod],
      ['Trạng thái thanh toán', PAYMENT_STATUS_LABELS[order.paymentStatus] ?? order.paymentStatus],
      ['Trạng thái đơn hàng', ORDER_STATUS_LABELS[order.status] ?? order.status],
      ['Ngày thanh toán', order.paidAt ? formatDateTime(order.paidAt) : ''],
    ],
    PAGE.margin + contentWidth / 2 + 12,
  );
  y = Math.min(leftEnd, rightEnd) - 8;

  // ---------- Bảng sản phẩm ----------
  const cols = [
    { key: 'no', label: 'STT', width: 32, align: 'center' },
    { key: 'title', label: 'Tên sách', width: contentWidth - 32 - 40 - 90 - 100, align: 'left' },
    { key: 'qty', label: 'SL', width: 40, align: 'center' },
    { key: 'price', label: 'Đơn giá', width: 90, align: 'right' },
    { key: 'total', label: 'Thành tiền', width: 100, align: 'right' },
  ];
  const pad = 6;
  const drawTableHeader = () => {
    page.drawRectangle({ x: PAGE.margin, y: y - 20, width: contentWidth, height: 22, color: COLORS.headerBg });
    let x = PAGE.margin;
    for (const col of cols) {
      text(col.label, x + pad, y - 13, { size: 9, font: fonts.bold, align: col.align, width: col.width - pad * 2 });
      x += col.width;
    }
    y -= 22;
  };
  drawTableHeader();

  order.items.forEach((item, index) => {
    const titleLines = wrapText(item.title, fonts.regular, 9.5, cols[1].width - pad * 2);
    const rowHeight = Math.max(22, titleLines.length * 12 + 10);
    if (y - rowHeight < PAGE.margin + 90) {
      newPage();
      drawTableHeader();
    }
    const values = {
      no: String(index + 1),
      qty: String(item.quantity),
      price: formatMoney(item.price),
      total: formatMoney(item.lineTotal),
    };
    let x = PAGE.margin;
    for (const col of cols) {
      if (col.key === 'title') {
        titleLines.forEach((line, i) => text(line, x + pad, y - 14 - i * 12, { size: 9.5 }));
      } else {
        text(values[col.key], x + pad, y - 14, { size: 9.5, align: col.align, width: col.width - pad * 2 });
      }
      x += col.width;
    }
    y -= rowHeight;
    hr(y);
  });

  // ---------- Tổng tiền ----------
  y -= 22;
  const totalBoxX = PAGE.width - PAGE.margin - 230;
  text('Tổng số lượng:', totalBoxX, y, { size: 10, color: COLORS.muted });
  text(String(order.itemCount), totalBoxX, y, { size: 10, align: 'right', width: 230 });
  y -= 18;
  text('TỔNG CỘNG:', totalBoxX, y, { size: 12, font: fonts.bold });
  text(formatMoney(order.totalPrice), totalBoxX, y, { size: 12, font: fonts.bold, color: COLORS.primary, align: 'right', width: 230 });

  if (order.status === 'CANCELLED') {
    text('ĐƠN HÀNG ĐÃ HỦY', PAGE.margin, y, { size: 12, font: fonts.bold, color: COLORS.danger });
  }

  // ---------- Chân trang ----------
  const qrSize = verifyUrl ? 86 : 0;
  y -= 40;
  if (y - (verifyUrl ? qrSize + 16 : 30) < PAGE.margin) newPage();
  hr(y);
  const footerWidth = verifyUrl ? contentWidth - qrSize - 16 : contentWidth;
  text('Cảm ơn quý khách đã mua sách tại cửa hàng!', PAGE.margin, y - 16, { size: 9.5, font: fonts.bold });
  const note = `Hóa đơn được tạo tự động bởi hệ thống ${store.name}. Mã đơn ${order.orderCode} dùng để tra cứu và đối chiếu.`;
  const noteLines = wrapText(note, fonts.regular, 8, footerWidth);
  noteLines.forEach((line, i) => {
    text(line, PAGE.margin, y - 30 - i * 10, { size: 8, color: COLORS.muted });
  });

  if (verifyUrl) {
    // Mã QR chỉ chứa link trang xác thực + mã đơn (KHÔNG chứa mã băm của chính file -> tránh vòng lặp)
    drawQrCode(page, verifyUrl, { x: PAGE.width - PAGE.margin - qrSize, y: y - 8 - qrSize, size: qrSize, color: COLORS.text });
    let infoY = y - 30 - noteLines.length * 10 - 8;
    text('Hóa đơn điện tử được xác thực trên Blockchain', PAGE.margin, infoY, { size: 8.5, font: fonts.bold, color: COLORS.primary });
    infoY -= 11;
    const how = 'Quét mã QR bên cạnh, hoặc mở link dưới đây rồi tải file PDF này lên để kiểm tra hóa đơn có bị chỉnh sửa hay không:';
    for (const line of [...wrapText(how, fonts.regular, 8, footerWidth), ...wrapText(verifyUrl, fonts.regular, 8, footerWidth)]) {
      text(line, PAGE.margin, infoY, { size: 8, color: COLORS.muted });
      infoY -= 10;
    }
  }

  // Đánh số trang
  const pages = doc.getPages();
  pages.forEach((p, i) => {
    page = p;
    text(`Trang ${i + 1}/${pages.length}`, PAGE.margin, 24, { size: 8, color: COLORS.muted, align: 'right', width: contentWidth });
  });

  // useObjectStreams: false -> cấu trúc file đơn giản, ổn định giữa các lần tạo
  return Buffer.from(await doc.save({ useObjectStreams: false }));
}
