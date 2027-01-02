import { AbiCoder, getAddress, isAddress, keccak256 } from 'ethers';

/**
 * Quy tắc thanh toán ETH - hàm thuần, không gọi chain / DB -> dễ unit test.
 */

/** Trạng thái tiền của 1 đơn trên contract OrderPayment (bảng crypto_payment.status) */
export const CryptoStatus = Object.freeze({
  QUOTED: 'QUOTED', // đã báo giá, khách chưa trả
  HELD: 'HELD', // khách đã trả, contract đang giữ tiền
  RELEASED: 'RELEASED', // đơn hoàn thành, tiền đã giải ngân cho shop
  REFUNDED: 'REFUNDED', // đã hoàn tiền về ví khách
});

/** enum PaymentStatus của contract: 0 NONE, 1 HELD, 2 RELEASED, 3 REFUNDED */
export const CHAIN_PAYMENT_STATUS = ['NONE', 'HELD', 'RELEASED', 'REFUNDED'];

const WEI_PER_ETH = 10n ** 18n;

/**
 * Đổi tiền VND của đơn sang wei theo tỉ giá demo "1 ETH = rate VND".
 * Tính bằng BigInt (số nguyên lớn) -> không sai số dấu phẩy động. Làm tròn LÊN để không thu thiếu.
 * Ví dụ: 231.000 đ, rate 1.000.000.000 -> 231.000 * 1e18 / 1e9 = 231.000.000.000.000 wei = 0,000231 ETH
 */
export function vndToWei(totalVnd, ethVndRate) {
  const vnd = BigInt(Math.round(Number(totalVnd)));
  const rate = BigInt(ethVndRate);
  if (vnd <= 0n || rate <= 0n) throw new RangeError('Amount and rate must be positive');
  return (vnd * WEI_PER_ETH + rate - 1n) / rate;
}

/** Chuẩn hóa địa chỉ ví (checksum EIP-55); sai định dạng -> null */
export function normalizeAddress(value) {
  return typeof value === 'string' && isAddress(value) ? getAddress(value) : null;
}

/**
 * Nội dung báo giá được ký - PHẢI giống hệt hàm quoteHash() trong OrderPayment.sol:
 *   keccak256(abi.encode(block.chainid, address(this), orderKey, payer, amountWei, expiresAt))
 */
export function quoteHash({ chainId, contractAddress, orderKey, payer, amountWei, expiresAt }) {
  const encoded = AbiCoder.defaultAbiCoder().encode(
    ['uint256', 'address', 'bytes32', 'address', 'uint256', 'uint256'],
    [BigInt(chainId), contractAddress, orderKey, payer, BigInt(amountWei), BigInt(expiresAt)],
  );
  return keccak256(encoded);
}

/** Số giây unix -> Date */
export const fromUnix = (seconds) => new Date(Number(seconds) * 1000);
export const toUnix = (date) => Math.floor(new Date(date).getTime() / 1000);
