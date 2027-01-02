import { useCallback, useEffect, useState } from 'react';
import MaterialIcon from '../../components/MaterialIcon.jsx';
import Button from '../../components/ui/Button.jsx';
import { errorMessage } from '../../lib/errors.js';
import { formatCurrency, formatDateTime } from '../../lib/format.js';
import { shopApi } from './shopApi.js';

const CONFIRM_POLL_MS = 3000;
const CONFIRM_MAX_TRIES = 40; // ~2 phút chờ giao dịch được đưa vào khối
const QUOTE_SAFETY_MS = 30_000; // báo giá sắp hết hạn (< 30 giây) -> xin báo giá mới trước khi trả

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const shortAddress = (address) => (address ? `${address.slice(0, 6)}…${address.slice(-4)}` : '');

/** Lỗi MetaMask (EIP-1193) -> câu dễ hiểu */
function walletErrorMessage(err) {
  if (err?.code === 4001) return 'Bạn đã từ chối yêu cầu trong MetaMask.';
  if (err?.code === -32002) return 'MetaMask đang chờ bạn xử lý một yêu cầu khác, hãy mở MetaMask.';
  if (typeof err?.code === 'number' && err?.message) return `MetaMask: ${err.message}`;
  return errorMessage(err);
}

/** Chuyển MetaMask sang đúng mạng của cửa hàng (Anvil local); chưa có mạng thì thêm mới */
async function ensureChain(ethereum, quote) {
  const chainId = `0x${Number(quote.chainId).toString(16)}`;
  try {
    await ethereum.request({ method: 'wallet_switchEthereumChain', params: [{ chainId }] });
  } catch (err) {
    if (err?.code !== 4902) throw err;
    await ethereum.request({
      method: 'wallet_addEthereumChain',
      params: [
        {
          chainId,
          chainName: 'Anvil local (PP Bookstore)',
          nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
          rpcUrls: [quote.rpcUrl],
        },
      ],
    });
  }
}

/**
 * Giai đoạn 7D - Thanh toán đơn bằng ETH qua MetaMask.
 * 1. Kết nối ví -> server báo giá (đã ký) cho đúng ví này
 * 2. MetaMask gửi giao dịch payOrder tới contract OrderPayment (contract tự kiểm chữ ký, số tiền, hạn)
 * 3. Hỏi server cho tới khi server ĐỌC CONTRACT thấy đã trả -> đơn Đã thanh toán + Đã xác nhận
 * Trình duyệt chỉ chuyển tiếp giao dịch server đã chuẩn bị, không tự tính tiền.
 */
export default function CryptoPayBox({ order, onPaid }) {
  const ethereum = typeof window === 'undefined' ? undefined : window.ethereum;
  const [account, setAccount] = useState(null);
  const [quote, setQuote] = useState(null);
  const [step, setStep] = useState('idle'); // idle | connecting | quoting | paying | confirming
  const [txHash, setTxHash] = useState(null);
  const [error, setError] = useState('');

  const loadQuote = useCallback(
    async (payer) => {
      setStep('quoting');
      try {
        const next = await shopApi.cryptoQuote(order.orderId, payer);
        setQuote(next);
        return next;
      } finally {
        setStep('idle');
      }
    },
    [order.orderId],
  );

  // Đổi tài khoản trong MetaMask -> báo giá cũ (gắn với ví cũ) không dùng được nữa
  useEffect(() => {
    if (!ethereum?.on) return undefined;
    const onAccounts = (accounts) => {
      setAccount(accounts[0] ?? null);
      setQuote(null);
    };
    ethereum.on('accountsChanged', onAccounts);
    return () => ethereum.removeListener?.('accountsChanged', onAccounts);
  }, [ethereum]);

  const connect = async () => {
    setError('');
    setStep('connecting');
    try {
      const [first] = await ethereum.request({ method: 'eth_requestAccounts' });
      setAccount(first);
      await loadQuote(first);
    } catch (err) {
      setError(walletErrorMessage(err));
      setStep('idle');
    }
  };

  /** Hỏi server mỗi 3 giây cho tới khi giao dịch được ghi nhận */
  const waitForConfirmation = async () => {
    setStep('confirming');
    for (let i = 0; i < CONFIRM_MAX_TRIES; i += 1) {
      try {
        onPaid(await shopApi.cryptoConfirm(order.orderId));
        return;
      } catch (err) {
        if (err?.code !== 1703) throw err; // 1703 = chain chưa thấy thanh toán -> chờ thêm
      }
      await sleep(CONFIRM_POLL_MS);
    }
    throw new Error('Chưa thấy giao dịch trên blockchain. Bấm "Kiểm tra lại" sau ít phút.');
  };

  const pay = async () => {
    setError('');
    try {
      let current = quote;
      if (!current || new Date(current.expiresAt).getTime() - Date.now() < QUOTE_SAFETY_MS) current = await loadQuote(account);
      await ensureChain(ethereum, current);
      setStep('paying');
      const hash = await ethereum.request({
        method: 'eth_sendTransaction',
        params: [{ from: account, to: current.tx.to, value: current.tx.value, data: current.tx.data }],
      });
      setTxHash(hash);
      await waitForConfirmation();
    } catch (err) {
      setError(walletErrorMessage(err));
      setStep('idle');
    }
  };

  const recheck = async () => {
    setError('');
    try {
      await waitForConfirmation();
    } catch (err) {
      setError(walletErrorMessage(err));
      setStep('idle');
    }
  };

  const busy = step !== 'idle';

  return (
    <div className="rounded-xl border border-violet-200 bg-violet-50/60 p-5">
      <div className="flex items-start gap-4">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-violet-600 text-white">
          <MaterialIcon className="text-[26px]">account_balance_wallet</MaterialIcon>
        </span>
        <div className="min-w-0 flex-1 space-y-2 text-sm">
          <p className="text-base font-bold text-slate-900">Thanh toán bằng ví MetaMask (ETH)</p>

          {!ethereum ? (
            <div className="space-y-1 text-slate-700">
              <p>Trình duyệt chưa có MetaMask.</p>
              <p>
                Cài tiện ích tại{' '}
                <a href="https://metamask.io/download/" target="_blank" rel="noreferrer" className="font-semibold text-violet-700 underline">
                  metamask.io
                </a>{' '}
                rồi tải lại trang. Bản demo dùng chain Anvil trên máy: nhập ví test của Anvil vào MetaMask (xem hướng dẫn của đồ án).
              </p>
            </div>
          ) : (
            <>
              {account ? (
                <p>
                  Ví: <b className="font-mono">{shortAddress(account)}</b>
                </p>
              ) : (
                <p className="text-slate-600">Kết nối ví để xem số ETH cần trả theo tỉ giá của cửa hàng.</p>
              )}

              {quote ? (
                <div className="rounded-lg bg-white px-3 py-2 ring-1 ring-violet-100">
                  <p>
                    Số tiền: <b className="text-lg text-violet-700">{quote.amountEth} ETH</b>{' '}
                    <span className="text-slate-500">({formatCurrency(quote.totalVnd)})</span>
                  </p>
                  <p className="text-xs text-slate-500">
                    Tỉ giá demo: 1 ETH = {formatCurrency(quote.ethVndRate)} · Báo giá hết hạn lúc {formatDateTime(quote.expiresAt)}
                  </p>
                  <p className="text-xs text-slate-500">
                    Contract: <span className="font-mono">{shortAddress(quote.contractAddress)}</span> · Chain ID {quote.chainId}
                  </p>
                </div>
              ) : null}

              {txHash ? (
                <p className="text-xs break-all text-slate-600">
                  Giao dịch: <span className="font-mono">{txHash}</span>
                </p>
              ) : null}

              {error ? (
                <p role="alert" className="flex items-center gap-1.5 text-sm text-red-700">
                  <MaterialIcon className="text-[18px]">error</MaterialIcon>
                  {error}
                </p>
              ) : null}

              <div className="flex items-center gap-2 pt-1">
                {!account ? (
                  <Button variant="primary" icon="link" disabled={busy} onClick={connect}>
                    {step === 'connecting' ? 'Đang kết nối...' : 'Kết nối MetaMask'}
                  </Button>
                ) : (
                  <Button variant="primary" icon="payments" disabled={busy || !quote} onClick={pay}>
                    {step === 'paying' ? 'Xác nhận trong MetaMask...' : step === 'confirming' ? 'Đang chờ blockchain...' : 'Thanh toán bằng MetaMask'}
                  </Button>
                )}
                {account && !busy ? (
                  <Button icon="refresh" onClick={recheck}>
                    Kiểm tra lại
                  </Button>
                ) : null}
              </div>
              <p className="text-xs text-violet-800">
                Tiền được smart contract giữ tới khi đơn hoàn thành; nếu đơn bị hủy, contract tự hoàn ETH về đúng ví đã trả.
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
