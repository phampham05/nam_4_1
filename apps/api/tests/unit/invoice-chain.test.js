import { makeError } from 'ethers';
import { describe, expect, it } from 'vitest';
import { AppError } from '../../src/common/errors/app-error.js';
import {
  fromBytes32,
  orderKeyOf,
  serializeChainWrite,
  toBytes32,
  toChainError,
  VERIFY_STATUS,
} from '../../src/modules/invoices/invoice.chain.js';
import { orderCodeSchema, revokeInvoiceSchema, verifyInvoiceSchema } from '../../src/modules/invoices/invoice.schemas.js';

describe('Kết nối blockchain (unit)', () => {
  it('Khóa đơn = keccak256(mã đơn): đúng chuẩn Ethereum, cố định, mỗi mã một khóa', () => {
    // keccak256("") là hằng số đã biết của Ethereum
    expect(orderKeyOf('')).toBe('0xc5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470');
    const key = orderKeyOf('DH-15513C74');
    expect(key).toMatch(/^0x[0-9a-f]{64}$/);
    expect(orderKeyOf('DH-15513C74')).toBe(key);
    expect(orderKeyOf('DH-15513C75')).not.toBe(key);
  });

  it('Đổi qua lại giữa SHA-256 trong DB (64 hex) và bytes32 trên chain (0x + 64 hex)', () => {
    const hex = 'AB'.repeat(32);
    expect(toBytes32(hex)).toBe(`0x${'ab'.repeat(32)}`);
    expect(toBytes32(`0x${hex}`)).toBe(`0x${'ab'.repeat(32)}`);
    expect(fromBytes32(`0x${hex}`)).toBe('ab'.repeat(32));
  });

  it('Thứ tự kết quả verify() khớp enum VerifyStatus của contract', () => {
    expect(VERIFY_STATUS).toEqual(['NOT_FOUND', 'VALID', 'REVOKED', 'HASH_MISMATCH']);
  });

  it('Lỗi contract / mạng -> mã lỗi dễ hiểu', () => {
    const revert = (name) => Object.assign(new Error('reverted'), { revert: { name } });
    expect(toChainError(revert('AlreadyIssued')).errorKey).toBe('INVOICE_CHAIN_CONFLICT');
    expect(toChainError(revert('AlreadyRevoked')).errorKey).toBe('INVOICE_ALREADY_REVOKED');
    expect(toChainError(revert('NotIssued')).errorKey).toBe('INVOICE_NOT_REVOCABLE');
    expect(toChainError(revert('NotOwner')).errorKey).toBe('CHAIN_NOT_OWNER');
    expect(toChainError(makeError('could not decode result data', 'BAD_DATA', { value: '0x' })).errorKey).toBe('CHAIN_CONTRACT_MISSING');
    expect(toChainError(new Error('connect ECONNREFUSED 127.0.0.1:8545')).errorKey).toBe('CHAIN_UNAVAILABLE');
    const own = new AppError('CHAIN_NOT_CONFIGURED');
    expect(toChainError(own)).toBe(own);
  });

  it('Ghi blockchain lần lượt từng giao dịch (không chạy chồng nhau), lỗi 1 việc không chặn việc sau', async () => {
    const log = [];
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const job = (name, ms, fail = false) =>
      serializeChainWrite(async () => {
        log.push(`${name}:start`);
        await sleep(ms);
        log.push(`${name}:end`);
        if (fail) throw new Error(name);
        return name;
      });
    const results = await Promise.allSettled([job('a', 30), job('b', 5, true), job('c', 1)]);
    expect(log).toEqual(['a:start', 'a:end', 'b:start', 'b:end', 'c:start', 'c:end']);
    expect(results.map((r) => r.status)).toEqual(['fulfilled', 'rejected', 'fulfilled']);
  });
});

describe('Dữ liệu đầu vào xác thực / thu hồi (unit)', () => {
  it('Mã đơn: tự đổi chữ hoa, phải đúng dạng DH- + 8 ký tự hex', () => {
    expect(orderCodeSchema.parse(' dh-15513c74 ')).toBe('DH-15513C74');
    expect(() => orderCodeSchema.parse('DH-123')).toThrow();
    expect(() => orderCodeSchema.parse("DH-15513C74' OR 1=1")).toThrow();
  });

  it('Mã băm phải là SHA-256 (64 hex); mã đơn bỏ trống được', () => {
    const hash = 'AB'.repeat(32);
    expect(verifyInvoiceSchema.parse({ pdfSha256: hash, orderCode: '' })).toEqual({ pdfSha256: 'ab'.repeat(32), orderCode: undefined });
    expect(() => verifyInvoiceSchema.parse({ pdfSha256: 'xyz' })).toThrow();
  });

  it('Lý do thu hồi: bắt buộc, tối đa 200 byte UTF-8 (tiếng Việt có dấu tốn 2-3 byte/ký tự)', () => {
    expect(revokeInvoiceSchema.parse({ reason: '  Khách trả hàng  ' })).toEqual({ reason: 'Khách trả hàng' });
    expect(() => revokeInvoiceSchema.parse({ reason: '' })).toThrow();
    expect(() => revokeInvoiceSchema.parse({ reason: 'ữ'.repeat(70) })).toThrow(); // 210 byte
    expect(revokeInvoiceSchema.parse({ reason: 'a'.repeat(200) }).reason).toHaveLength(200);
  });
});
