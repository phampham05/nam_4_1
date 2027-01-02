import { Contract, getBytes, Interface, JsonRpcProvider, Wallet } from 'ethers';
import { AppError } from '../../common/errors/app-error.js';
import { env, isTest } from '../../config/env.js';
import { CHAIN_PAYMENT_STATUS, quoteHash } from './crypto.rules.js';

/**
 * Kết nối contract OrderPayment (apps/chain/contracts/OrderPayment.sol) bằng ethers v6.
 * Ví cửa hàng (CHAIN_PRIVATE_KEY) vừa là chủ contract (giải ngân / hoàn tiền) vừa là ví KÝ BÁO GIÁ.
 * Giống invoice.chain.js: test thay bằng bản giả lập qua setCryptoClientForTest().
 */

export const ORDER_PAYMENT_ABI = [
  'function owner() view returns (address)',
  'function quoteSigner() view returns (address)',
  'function payOrder(bytes32 orderKey, uint256 amountWei, uint256 expiresAt, bytes signature) payable',
  'function releasePayment(bytes32 orderKey)',
  'function refundPayment(bytes32 orderKey, string reason)',
  'function getPayment(bytes32 orderKey) view returns (uint8 status, address payer, uint256 amount, uint64 paidAt)',
  'event OrderPaid(bytes32 indexed orderKey, address indexed payer, uint256 amount, uint64 paidAt)',
  'event PaymentReleased(bytes32 indexed orderKey, uint256 amount)',
  'event PaymentRefunded(bytes32 indexed orderKey, address indexed payer, uint256 amount, string reason)',
  'error NotOwner()',
  'error InvalidInput()',
  'error AlreadyPaid(bytes32 orderKey)',
  'error QuoteExpired(uint256 expiresAt)',
  'error WrongAmount(uint256 expected, uint256 received)',
  'error InvalidSignature()',
  'error NotHeld(bytes32 orderKey)',
  'error NotRefundable(bytes32 orderKey)',
  'error InsufficientBalance(uint256 available, uint256 requested)',
  'error TransferFailed()',
];

const paymentInterface = new Interface(ORDER_PAYMENT_ABI);

/** Dữ liệu giao dịch payOrder để MetaMask gửi (trình duyệt không cần thư viện ethers) */
export function encodePayOrder({ orderKey, amountWei, expiresAt, signature }) {
  return paymentInterface.encodeFunctionData('payOrder', [orderKey, BigInt(amountWei), BigInt(expiresAt), signature]);
}

function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new AppError('CHAIN_UNAVAILABLE', `Blockchain did not respond within ${ms} ms`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/** Lỗi contract -> mô tả ngắn lưu vào crypto_payment.last_error / AppError */
export function describeChainError(err) {
  if (err instanceof AppError) return err;
  const name = err?.revert?.name;
  if (name === 'NotOwner') return new AppError('CHAIN_NOT_OWNER');
  if (name) return new AppError('CHAIN_UNAVAILABLE', `OrderPayment reverted: ${name}`);
  if (err?.code === 'BAD_DATA') return new AppError('CHAIN_CONTRACT_MISSING');
  return new AppError('CHAIN_UNAVAILABLE');
}

function createDisabledClient() {
  const missing = ['PAYMENT_CONTRACT_ADDRESS', 'CHAIN_PRIVATE_KEY'].filter((name) => !env[name]);
  const reason = isTest
    ? 'ETH payment is disabled while running tests'
    : `ETH payment is not configured: missing ${missing.join(', ')} in apps/api/.env (restart the API after editing)`;
  const fail = async () => {
    throw new AppError('CRYPTO_NOT_CONFIGURED', reason);
  };
  return {
    configured: false,
    contractAddress: env.PAYMENT_CONTRACT_ADDRESS ?? null,
    chainId: env.CHAIN_ID,
    signQuote: fail,
    getPayment: fail,
    findPaidTx: fail,
    release: fail,
    refund: fail,
  };
}

function createEthersClient() {
  const provider = new JsonRpcProvider(env.CHAIN_RPC_URL, env.CHAIN_ID, { staticNetwork: true });
  provider.pollingInterval = 500;
  const wallet = new Wallet(env.CHAIN_PRIVATE_KEY, provider);
  const contract = new Contract(env.PAYMENT_CONTRACT_ADDRESS, ORDER_PAYMENT_ABI, wallet);
  const call = (work) =>
    withTimeout(work(), env.CHAIN_TIMEOUT_MS).catch((err) => {
      throw describeChainError(err);
    });

  return {
    configured: true,
    contractAddress: env.PAYMENT_CONTRACT_ADDRESS,
    chainId: env.CHAIN_ID,

    /** Ký báo giá theo chuẩn EIP-191 (giống MetaMask signMessage) - contract kiểm lại bằng ecrecover */
    signQuote: async (quote) => {
      const hash = quoteHash({ ...quote, chainId: env.CHAIN_ID, contractAddress: env.PAYMENT_CONTRACT_ADDRESS });
      return wallet.signMessage(getBytes(hash));
    },

    getPayment: (orderKey) =>
      call(async () => {
        const [status, payer, amount, paidAt] = await contract.getPayment(orderKey);
        return { status: CHAIN_PAYMENT_STATUS[Number(status)] ?? 'NONE', payer, amountWei: amount.toString(), paidAt: Number(paidAt) };
      }),

    /** Giao dịch payOrder của đơn (đọc event OrderPaid) */
    findPaidTx: (orderKey) =>
      call(async () => {
        const [event] = await contract.queryFilter(contract.filters.OrderPaid(orderKey));
        return event ? event.transactionHash : null;
      }),

    release: (orderKey) =>
      call(async () => {
        const receipt = await (await contract.releasePayment(orderKey)).wait();
        return { txHash: receipt.hash };
      }),

    refund: (orderKey, reason) =>
      call(async () => {
        const receipt = await (await contract.refundPayment(orderKey, reason)).wait();
        return { txHash: receipt.hash };
      }),
  };
}

let testClient = null;
let realClient = null;

export function getCryptoClient() {
  if (testClient) return testClient;
  if (isTest) return createDisabledClient();
  if (!env.PAYMENT_CONTRACT_ADDRESS || !env.CHAIN_PRIVATE_KEY) return createDisabledClient();
  realClient ??= createEthersClient();
  return realClient;
}

/** Chỉ dùng trong test: thay chain thật bằng bản giả lập (null để bỏ) */
export function setCryptoClientForTest(client) {
  testClient = client;
}
