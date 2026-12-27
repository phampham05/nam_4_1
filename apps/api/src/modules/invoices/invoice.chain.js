import { Contract, id as keccak256Utf8, isError, JsonRpcProvider, Wallet } from 'ethers';
import { AppError } from '../../common/errors/app-error.js';
import { env, isTest } from '../../config/env.js';

/**
 * Kết nối tới smart contract InvoiceRegistry (apps/chain/contracts/InvoiceRegistry.sol) bằng ethers v6.
 *
 * - ABI viết dạng chữ (human-readable) ngay tại đây -> API không phụ thuộc thư mục build của Hardhat.
 * - Ví cửa hàng (CHAIN_PRIVATE_KEY) là chủ contract: chỉ ví này phát hành / thu hồi được.
 * - Mọi lỗi được đổi thành AppError có mã rõ ràng (chain tắt, chưa deploy, sai ví...).
 *
 * Service chỉ dùng các hàm của "chain client" dưới đây, nên test có thể thay bằng bản giả lập
 * (setChainClientForTest) mà không cần chạy blockchain thật.
 */

export const INVOICE_REGISTRY_ABI = [
  'function owner() view returns (address)',
  'function issueInvoice(bytes32 orderKey, bytes32 pdfHash, uint256 totalAmount)',
  'function revokeInvoice(bytes32 orderKey, string reason)',
  'function getInvoice(bytes32 orderKey) view returns (bool exists, bytes32 pdfHash, uint256 totalAmount, uint64 issuedAt, uint64 revokedAt, string revokeReason)',
  'function verify(bytes32 orderKey, bytes32 pdfHash) view returns (uint8)',
  'event InvoiceIssued(bytes32 indexed orderKey, bytes32 pdfHash, uint256 totalAmount, uint64 issuedAt)',
  'event InvoiceRevoked(bytes32 indexed orderKey, string reason, uint64 revokedAt)',
  'error NotOwner()',
  'error InvalidInput()',
  'error AlreadyIssued(bytes32 orderKey)',
  'error NotIssued(bytes32 orderKey)',
  'error AlreadyRevoked(bytes32 orderKey)',
];

/** Kết quả hàm verify() của contract (enum VerifyStatus) */
export const VERIFY_STATUS = ['NOT_FOUND', 'VALID', 'REVOKED', 'HASH_MISMATCH'];

/** Khóa tra cứu trên chain = keccak256(mã đơn), vd: keccak256("DH-15513C74") */
export const orderKeyOf = (orderCode) => keccak256Utf8(orderCode);

/** '0x' + 64 hex <-> 64 hex (trong DB lưu không có tiền tố 0x) */
export const toBytes32 = (hex) => (hex.startsWith('0x') ? hex : `0x${hex}`).toLowerCase();
export const fromBytes32 = (hex) => hex.replace(/^0x/, '').toLowerCase();

const toDate = (seconds) => (Number(seconds) > 0 ? new Date(Number(seconds) * 1000) : null);

function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new AppError('CHAIN_UNAVAILABLE', `Blockchain did not respond within ${ms} ms`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/** Đổi lỗi của ethers / contract thành AppError dễ hiểu */
export function toChainError(err) {
  if (err instanceof AppError) return err;
  const revert = err?.revert?.name;
  if (revert === 'AlreadyIssued') return new AppError('INVOICE_CHAIN_CONFLICT');
  if (revert === 'AlreadyRevoked') return new AppError('INVOICE_ALREADY_REVOKED');
  if (revert === 'NotIssued') return new AppError('INVOICE_NOT_REVOCABLE');
  if (revert === 'NotOwner') return new AppError('CHAIN_NOT_OWNER');
  if (revert === 'InvalidInput') return new AppError('INVALID_KEY', 'Invalid invoice data for the blockchain');
  // Địa chỉ contract không có code (chain bị xóa / chưa deploy) -> dữ liệu trả về rỗng, không giải mã được
  if (isError(err, 'BAD_DATA')) return new AppError('CHAIN_CONTRACT_MISSING');
  return new AppError('CHAIN_UNAVAILABLE');
}

/** Chain client "tắt": dùng khi chưa cấu hình, và mặc định khi chạy test (không ghi rác lên chain thật) */
function createDisabledClient() {
  const missing = ['INVOICE_CONTRACT_ADDRESS', 'CHAIN_PRIVATE_KEY'].filter((name) => !env[name]);
  // Nói rõ thiếu biến nào để dễ sửa (khởi động lại API sau khi sửa .env)
  const reason = isTest
    ? 'Blockchain is disabled while running tests'
    : `Blockchain is not configured: missing ${missing.join(', ')} in apps/api/.env (restart the API after editing)`;
  const fail = async () => {
    throw new AppError('CHAIN_NOT_CONFIGURED', reason);
  };
  return {
    configured: false,
    contractAddress: env.INVOICE_CONTRACT_ADDRESS ?? null,
    chainId: env.CHAIN_ID,
    getInvoice: fail,
    verify: fail,
    issue: fail,
    revoke: fail,
    findIssueTx: fail,
  };
}

function createEthersClient() {
  // staticNetwork: không dò mạng lúc khởi tạo -> chain tắt thì báo lỗi ngay, không thử lại mãi
  const provider = new JsonRpcProvider(env.CHAIN_RPC_URL, env.CHAIN_ID, { staticNetwork: true });
  provider.pollingInterval = 500;
  const wallet = new Wallet(env.CHAIN_PRIVATE_KEY, provider);
  const contract = new Contract(env.INVOICE_CONTRACT_ADDRESS, INVOICE_REGISTRY_ABI, wallet);
  const call = (work) => withTimeout(work(), env.CHAIN_TIMEOUT_MS).catch((err) => {
    throw toChainError(err);
  });

  const blockTime = async (blockNumber) => toDate((await provider.getBlock(blockNumber))?.timestamp ?? 0);

  return {
    configured: true,
    contractAddress: env.INVOICE_CONTRACT_ADDRESS,
    chainId: env.CHAIN_ID,

    getInvoice: (orderKey) =>
      call(async () => {
        const [exists, pdfHash, totalAmount, issuedAt, revokedAt, revokeReason] = await contract.getInvoice(orderKey);
        return {
          exists,
          pdfHash: fromBytes32(pdfHash),
          totalAmount: Number(totalAmount),
          issuedAt: toDate(issuedAt),
          revokedAt: toDate(revokedAt),
          revokeReason: revokeReason || null,
        };
      }),

    verify: (orderKey, pdfSha256) =>
      call(async () => VERIFY_STATUS[Number(await contract.verify(orderKey, toBytes32(pdfSha256)))] ?? 'NOT_FOUND'),

    issue: (orderKey, pdfSha256, totalAmount) =>
      call(async () => {
        const tx = await contract.issueInvoice(orderKey, toBytes32(pdfSha256), BigInt(totalAmount));
        const receipt = await tx.wait();
        return { txHash: receipt.hash, blockNumber: receipt.blockNumber, issuedAt: await blockTime(receipt.blockNumber) };
      }),

    revoke: (orderKey, reason) =>
      call(async () => {
        const tx = await contract.revokeInvoice(orderKey, reason);
        const receipt = await tx.wait();
        return { txHash: receipt.hash, blockNumber: receipt.blockNumber, revokedAt: await blockTime(receipt.blockNumber) };
      }),

    /** Tìm lại giao dịch phát hành qua event (dùng khi chain đã có hóa đơn nhưng DB chưa kịp lưu tx) */
    findIssueTx: (orderKey) =>
      call(async () => {
        const [event] = await contract.queryFilter(contract.filters.InvoiceIssued(orderKey));
        return event ? { txHash: event.transactionHash, blockNumber: event.blockNumber } : null;
      }),
  };
}

let testClient = null;
let realClient = null;

/** Chain client đang dùng: bản giả lập khi test, bản thật khi đã cấu hình đủ, ngược lại là bản "tắt" */
export function getChainClient() {
  if (testClient) return testClient;
  if (isTest) return createDisabledClient();
  if (!env.INVOICE_CONTRACT_ADDRESS || !env.CHAIN_PRIVATE_KEY) return createDisabledClient();
  realClient ??= createEthersClient();
  return realClient;
}

/** Chỉ dùng trong test: thay chain thật bằng bản giả lập (truyền null để bỏ) */
export function setChainClientForTest(client) {
  testClient = client;
}

/**
 * Hàng đợi ghi blockchain: mỗi lúc chỉ gửi 1 giao dịch từ ví cửa hàng.
 * Tránh 2 giao dịch dùng trùng số nonce khi nhiều đơn hoàn thành cùng lúc.
 */
let writeQueue = Promise.resolve();
export function serializeChainWrite(work) {
  const run = writeQueue.then(work, work);
  writeQueue = run.catch(() => {});
  return run;
}
