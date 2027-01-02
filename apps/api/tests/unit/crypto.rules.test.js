import { getBytes, Interface, verifyMessage, Wallet } from 'ethers';
import { describe, expect, it } from 'vitest';
import { encodePayOrder, ORDER_PAYMENT_ABI } from '../../src/modules/crypto/crypto.chain.js';
import { normalizeAddress, quoteHash, vndToWei } from '../../src/modules/crypto/crypto.rules.js';
import { cryptoQuoteSchema } from '../../src/modules/crypto/crypto.schemas.js';
import { truncateUtf8 } from '../../src/modules/crypto/crypto.service.js';

// Ví test số 0 của Anvil/Hardhat (khóa công khai trong tài liệu, chỉ dùng cho chain cục bộ)
const shopWallet = new Wallet('0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80');
const QUOTE = {
  chainId: 31337,
  contractAddress: '0x0165878A594ca255338adfa4d48449f69242Eb8F',
  orderKey: `0x${'12'.repeat(32)}`,
  payer: '0x70997970C51812dc3A010C7d01b50e0d17dc79C8',
  amountWei: '231000000000000',
  expiresAt: 1_767_000_000,
};

describe('Giai đoạn 7D - thanh toán ETH (unit)', () => {
  it('Đổi VND -> wei theo tỉ giá demo, tính bằng số nguyên lớn, làm tròn lên', () => {
    expect(vndToWei(231000, 1_000_000_000)).toBe(231_000_000_000_000n); // 0,000231 ETH
    expect(vndToWei('152000.00', 1_000_000_000)).toBe(152_000_000_000_000n);
    expect(vndToWei(1, 3)).toBe(333_333_333_333_333_334n); // 1e18 / 3 làm tròn LÊN -> không thu thiếu
    expect(() => vndToWei(0, 1_000_000_000)).toThrow();
  });

  it('Báo giá ký bằng ví cửa hàng khôi phục đúng địa chỉ ví (giống ecrecover trong contract)', async () => {
    const hash = quoteHash(QUOTE);
    const signature = await shopWallet.signMessage(getBytes(hash));
    expect(verifyMessage(getBytes(hash), signature)).toBe(shopWallet.address);
    // Đổi bất kỳ trường nào -> hash khác -> chữ ký cũ không còn đúng
    expect(quoteHash({ ...QUOTE, amountWei: '1' })).not.toBe(hash);
    expect(quoteHash({ ...QUOTE, payer: shopWallet.address })).not.toBe(hash);
    expect(quoteHash({ ...QUOTE, chainId: 11155111 })).not.toBe(hash);
  });

  it('Dữ liệu giao dịch payOrder giải mã lại đúng tham số', () => {
    const signature = `0x${'ab'.repeat(65)}`;
    const data = encodePayOrder({ ...QUOTE, signature });
    const decoded = new Interface(ORDER_PAYMENT_ABI).decodeFunctionData('payOrder', data);
    expect(decoded[0]).toBe(QUOTE.orderKey);
    expect(decoded[1]).toBe(231_000_000_000_000n);
    expect(decoded[2]).toBe(BigInt(QUOTE.expiresAt));
    expect(decoded[3]).toBe(signature);
  });

  it('Địa chỉ ví: chuẩn hóa checksum, sai định dạng bị từ chối; lý do hoàn tiền cắt theo byte UTF-8', () => {
    expect(normalizeAddress('0x70997970c51812dc3a010c7d01b50e0d17dc79c8')).toBe(QUOTE.payer);
    expect(normalizeAddress('0x123')).toBeNull();
    expect(cryptoQuoteSchema.parse({ payer: ` ${QUOTE.payer.toLowerCase()} ` }).payer).toBe(QUOTE.payer);
    expect(cryptoQuoteSchema.safeParse({ payer: 'abc' }).success).toBe(false);

    const reason = 'Đơn hàng bị hủy '.repeat(20);
    const cut = truncateUtf8(reason, 200);
    expect(Buffer.byteLength(cut, 'utf8')).toBeLessThanOrEqual(200);
    expect(reason.startsWith(cut)).toBe(true);
  });
});
