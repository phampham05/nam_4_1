import { describe, expect, it } from 'vitest';
import { signSepayPayload, verifySepaySignature } from '../../src/modules/payments/sepay-signature.js';

const secret = 'sepay-test-secret';
const body = Buffer.from('{"id":1,"transferType":"in","transferAmount":231000}');
const now = 1_767_000_000;
const signed = (timestamp = now, key = secret, raw = body) => ({
  'x-sepay-timestamp': String(timestamp),
  'x-sepay-signature': `sha256=${signSepayPayload(key, String(timestamp), raw)}`,
});
const verify = (headers, extra = {}) =>
  verifySepaySignature({ mode: 'hmac', secret, headers, rawBody: body, nowSeconds: now, toleranceSeconds: 300, ...extra });

describe('Giai đoạn 7B - xác thực webhook SePay (unit)', () => {
  it('HMAC-SHA256 đúng secret + timestamp còn hạn -> hợp lệ', () => {
    expect(verify(signed())).toEqual({ ok: true });
    expect(verify(signed(now - 299))).toEqual({ ok: true });
  });

  it('Sai secret / body bị sửa / thiếu header -> từ chối', () => {
    expect(verify(signed(now, 'secret-khac')).reason).toBe('BAD_SIGNATURE');
    expect(verify(signed(now, secret, Buffer.from('{"id":1,"transferAmount":999999999}'))).reason).toBe('BAD_SIGNATURE');
    expect(verify({}).reason).toBe('MISSING_TIMESTAMP');
    expect(verify({ 'x-sepay-timestamp': String(now) }).reason).toBe('MISSING_SIGNATURE');
  });

  it('Timestamp quá 5 phút (gửi lại request cũ - replay attack) -> từ chối', () => {
    expect(verify(signed(now - 301)).reason).toBe('STALE_TIMESTAMP');
    expect(verify(signed(now + 301)).reason).toBe('STALE_TIMESTAMP');
  });

  it('Chế độ API Key và trường hợp chưa cấu hình secret', () => {
    const apikey = (authorization) => verifySepaySignature({ mode: 'apikey', secret, headers: { authorization }, rawBody: body });
    expect(apikey(`Apikey ${secret}`)).toEqual({ ok: true });
    expect(apikey('Apikey sai').reason).toBe('BAD_API_KEY');
    expect(apikey(`Bearer ${secret}`).reason).toBe('MISSING_API_KEY');
    expect(verifySepaySignature({ mode: 'hmac', secret: undefined, headers: signed(), rawBody: body }).reason).toBe('NOT_CONFIGURED');
  });
});
