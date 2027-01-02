import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CryptoPayBox from '../../src/features/shop/CryptoPayBox.jsx';
import { shopApi } from '../../src/features/shop/shopApi.js';

vi.mock('../../src/features/shop/shopApi.js', () => ({ shopApi: { cryptoQuote: vi.fn(), cryptoConfirm: vi.fn() } }));

const PAYER = '0x70997970C51812dc3A010C7d01b50e0d17dc79C8';
const ORDER = { orderId: 'o1', orderCode: 'DH-B9688D6A', totalPrice: 231000 };
const QUOTE = {
  chainId: 31337,
  rpcUrl: 'http://127.0.0.1:8545',
  contractAddress: '0x0165878A594ca255338adfa4d48449f69242Eb8F',
  totalVnd: 231000,
  ethVndRate: 1000000000,
  amountEth: '0.000231',
  expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
  tx: { to: '0x0165878A594ca255338adfa4d48449f69242Eb8F', value: '0xd217c0a4c000', data: '0xabcdef' },
};
const TX_HASH = `0x${'7'.repeat(64)}`;

/** MetaMask giả (EIP-1193): ghi lại các yêu cầu; chưa có mạng 31337 -> báo lỗi 4902 để web tự thêm mạng */
function installMetaMask({ rejectPayment = false } = {}) {
  const request = vi.fn(async ({ method }) => {
    if (method === 'eth_requestAccounts') return [PAYER];
    if (method === 'wallet_switchEthereumChain') throw Object.assign(new Error('Unrecognized chain'), { code: 4902 });
    if (method === 'wallet_addEthereumChain') return null;
    if (method === 'eth_sendTransaction') {
      if (rejectPayment) throw Object.assign(new Error('User rejected'), { code: 4001 });
      return TX_HASH;
    }
    throw new Error(`unexpected ${method}`);
  });
  window.ethereum = { request, on: vi.fn(), removeListener: vi.fn() };
  return request;
}

describe('Giai đoạn 7D - thanh toán bằng MetaMask', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    shopApi.cryptoQuote.mockResolvedValue(QUOTE);
  });
  afterEach(() => {
    delete window.ethereum;
  });

  it('Chưa cài MetaMask -> hướng dẫn cài', () => {
    render(<CryptoPayBox order={ORDER} onPaid={vi.fn()} />);
    expect(screen.getByText('Trình duyệt chưa có MetaMask.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'metamask.io' })).toHaveAttribute('href', 'https://metamask.io/download/');
  });

  it('Kết nối ví -> báo giá; thanh toán: thêm mạng Anvil, gửi đúng giao dịch server chuẩn bị, chờ server xác nhận', async () => {
    const request = installMetaMask();
    const onPaid = vi.fn();
    const paidOrder = { ...ORDER, status: 'CONFIRMED', paymentStatus: 'PAID' };
    shopApi.cryptoConfirm.mockResolvedValue(paidOrder);
    render(<CryptoPayBox order={ORDER} onPaid={onPaid} />);

    fireEvent.click(screen.getByRole('button', { name: 'Kết nối MetaMask' }));
    expect(await screen.findByText('0.000231 ETH')).toBeInTheDocument();
    expect(shopApi.cryptoQuote).toHaveBeenCalledWith('o1', PAYER);

    fireEvent.click(screen.getByRole('button', { name: 'Thanh toán bằng MetaMask' }));
    await waitFor(() => expect(onPaid).toHaveBeenCalledWith(paidOrder));

    const methods = request.mock.calls.map(([arg]) => arg.method);
    expect(methods).toEqual(['eth_requestAccounts', 'wallet_switchEthereumChain', 'wallet_addEthereumChain', 'eth_sendTransaction']);
    const addChain = request.mock.calls[2][0].params[0];
    expect(addChain).toMatchObject({ chainId: '0x7a69', rpcUrls: ['http://127.0.0.1:8545'] });
    expect(request.mock.calls[3][0].params[0]).toEqual({ from: PAYER, ...QUOTE.tx });
    expect(screen.getByText(TX_HASH)).toBeInTheDocument();
  });

  it('Khách từ chối trong MetaMask -> báo lỗi, không gọi xác nhận', async () => {
    installMetaMask({ rejectPayment: true });
    render(<CryptoPayBox order={ORDER} onPaid={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Kết nối MetaMask' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Thanh toán bằng MetaMask' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Bạn đã từ chối yêu cầu trong MetaMask.');
    expect(shopApi.cryptoConfirm).not.toHaveBeenCalled();
  });
});
