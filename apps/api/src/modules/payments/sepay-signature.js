import crypto from 'node:crypto';

/**
 * Xác thực request webhook của SePay (theo tài liệu developer.sepay.vn "Xác thực webhook").
 *
 * - hmac (khuyên dùng): SePay ký chuỗi "{timestamp}.{raw body}" bằng HMAC-SHA256 với Secret Key, gửi kèm
 *     X-SePay-Signature: sha256={hex}
 *     X-SePay-Timestamp: {unix giây}
 *   -> server tự tính lại chữ ký trên body GỐC (chưa parse) và so sánh; timestamp lệch quá `toleranceSeconds`
 *      bị từ chối để chống gửi lại request cũ (replay attack). Secret Key không bao giờ đi trên mạng.
 * - apikey: header "Authorization: Apikey {API_KEY}".
 *
 * So sánh bằng timingSafeEqual -> không lộ thông tin qua thời gian phản hồi (timing attack).
 * Trả về { ok: true } hoặc { ok: false, reason }.
 */
export function verifySepaySignature({ mode, secret, headers = {}, rawBody, nowSeconds = Math.floor(Date.now() / 1000), toleranceSeconds = 300 }) {
  if (!secret) return { ok: false, reason: 'NOT_CONFIGURED' };
  const header = (name) => {
    const value = headers[name.toLowerCase()];
    return typeof value === 'string' ? value.trim() : '';
  };

  if (mode === 'apikey') {
    const auth = header('authorization');
    if (!auth.toLowerCase().startsWith('apikey ')) return { ok: false, reason: 'MISSING_API_KEY' };
    return safeEqual(auth.slice(7).trim(), secret) ? { ok: true } : { ok: false, reason: 'BAD_API_KEY' };
  }

  const timestamp = header('x-sepay-timestamp');
  const signature = header('x-sepay-signature');
  if (!/^\d{1,12}$/.test(timestamp)) return { ok: false, reason: 'MISSING_TIMESTAMP' };
  if (Math.abs(nowSeconds - Number(timestamp)) > toleranceSeconds) return { ok: false, reason: 'STALE_TIMESTAMP' };
  if (!signature.toLowerCase().startsWith('sha256=')) return { ok: false, reason: 'MISSING_SIGNATURE' };
  if (!Buffer.isBuffer(rawBody)) return { ok: false, reason: 'MISSING_BODY' };

  const expected = signSepayPayload(secret, timestamp, rawBody);
  return safeEqual(signature.slice(7).toLowerCase(), expected) ? { ok: true } : { ok: false, reason: 'BAD_SIGNATURE' };
}

/** Chữ ký hex của SePay: HMAC-SHA256(secret, "{timestamp}.{raw body}") - dùng chung cho script giả lập */
export function signSepayPayload(secret, timestamp, rawBody) {
  return crypto
    .createHmac('sha256', secret)
    .update(`${timestamp}.`)
    .update(rawBody)
    .digest('hex');
}

/** So sánh 2 chuỗi trong thời gian cố định (băm trước để 2 bên luôn cùng độ dài) */
function safeEqual(a, b) {
  const left = crypto.createHash('sha256').update(String(a)).digest();
  const right = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(left, right);
}
