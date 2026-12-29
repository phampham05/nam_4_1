import { expect } from 'chai';
import hre from 'hardhat';

const { ethers } = hre;

// Giống API sẽ dùng: khóa đơn = keccak256(mã đơn); tỉ giá demo 1 ETH = 1.000.000.000 VND -> 1 VND = 1e9 wei
const orderKey = (code) => ethers.keccak256(ethers.toUtf8Bytes(code));
const vndToWei = (vnd) => BigInt(vnd) * 1_000_000_000n;
const Status = { NONE: 0n, HELD: 1n, RELEASED: 2n, REFUNDED: 3n };
const any = () => true;

const KEY = orderKey('DH-B9688D6A');
const PRICE = vndToWei(231_000); // 0.000231 ETH

const now = async () => BigInt((await ethers.provider.getBlock('latest')).timestamp);
const increaseTime = async (seconds) => {
  await ethers.provider.send('evm_increaseTime', [seconds]);
  await ethers.provider.send('evm_mine', []);
};

describe('OrderPayment', () => {
  let contract;
  let shop; // ví cửa hàng: owner + ký báo giá
  let customer; // ví khách (MetaMask)
  let stranger; // ví người lạ

  /** Báo giá như API: ký quoteHash(...) bằng chuẩn EIP-191 (signMessage) */
  async function signQuote({ key = KEY, payer = customer, amount = PRICE, expiresAt, signer = shop, target = contract } = {}) {
    const expiry = expiresAt ?? (await now()) + 900n; // 15 phút
    const hash = await target.quoteHash(key, payer.address, amount, expiry);
    const signature = await signer.signMessage(ethers.getBytes(hash));
    return { key, amount, expiresAt: expiry, signature };
  }

  const pay = (quote, { from = customer, value = quote.amount } = {}) =>
    contract.connect(from).payOrder(quote.key, quote.amount, quote.expiresAt, quote.signature, { value });

  beforeEach(async () => {
    [shop, customer, stranger] = await ethers.getSigners();
    contract = await ethers.deployContract('OrderPayment', [shop.address]);
    await contract.waitForDeployment();
  });

  describe('Khởi tạo', () => {
    it('Ví deploy là chủ sở hữu, ví ký báo giá đúng như truyền vào, chưa giữ tiền nào', async () => {
      expect(await contract.owner()).to.equal(shop.address);
      expect(await contract.quoteSigner()).to.equal(shop.address);
      expect(await contract.heldTotal()).to.equal(0n);
      expect(await contract.releasedBalance()).to.equal(0n);
    });

    it('Không gửi ETH thẳng vào contract được (phải qua payOrder)', async () => {
      await expect(customer.sendTransaction({ to: await contract.getAddress(), value: 1n })).to.be.reverted;
    });
  });

  describe('Khách thanh toán', () => {
    it('Báo giá hợp lệ -> tiền bị contract giữ (HELD), phát event OrderPaid', async () => {
      const quote = await signQuote();
      await expect(pay(quote)).to.emit(contract, 'OrderPaid').withArgs(KEY, customer.address, PRICE, any);
      await expect(pay(await signQuote({ key: orderKey('DH-00000001') }))).to.changeEtherBalances(
        [customer, contract],
        [-PRICE, PRICE],
      );

      const [status, payer, amount, paidAt] = await contract.getPayment(KEY);
      expect(status).to.equal(Status.HELD);
      expect(payer).to.equal(customer.address);
      expect(amount).to.equal(PRICE);
      expect(paidAt).to.be.greaterThan(0n);
      expect(await contract.heldTotal()).to.equal(PRICE * 2n);
      expect(await contract.paymentCount()).to.equal(2n);
    });

    it('Trả thiếu / thừa so với báo giá -> bị từ chối', async () => {
      const quote = await signQuote();
      await expect(pay(quote, { value: PRICE - 1n }))
        .to.be.revertedWithCustomError(contract, 'WrongAmount')
        .withArgs(PRICE, PRICE - 1n);
      await expect(pay(quote, { value: PRICE + 1n })).to.be.revertedWithCustomError(contract, 'WrongAmount');
    });

    it('Tự sửa số tiền trong báo giá (trả rẻ hơn) -> chữ ký không còn khớp', async () => {
      const quote = await signQuote();
      const cheaper = { ...quote, amount: PRICE / 2n };
      await expect(pay(cheaper)).to.be.revertedWithCustomError(contract, 'InvalidSignature');
    });

    it('Báo giá do ví lạ ký / dùng báo giá của ví khác -> bị từ chối', async () => {
      await expect(pay(await signQuote({ signer: stranger }))).to.be.revertedWithCustomError(contract, 'InvalidSignature');
      // Báo giá ký cho ví khách nhưng người lạ đem đi trả
      await expect(pay(await signQuote(), { from: stranger })).to.be.revertedWithCustomError(contract, 'InvalidSignature');
    });

    it('Chữ ký của contract khác (deploy lại) không dùng lại được', async () => {
      const other = await ethers.deployContract('OrderPayment', [shop.address]);
      const quoteForOther = await signQuote({ target: other });
      await expect(pay(quoteForOther)).to.be.revertedWithCustomError(contract, 'InvalidSignature');
    });

    it('Chữ ký sai định dạng / dạng "biến dạng" (s lớn) -> bị từ chối', async () => {
      const quote = await signQuote();
      await expect(pay({ ...quote, signature: '0x1234' })).to.be.revertedWithCustomError(contract, 'InvalidSignature');

      // Từ 1 chữ ký hợp lệ (r, s, v) tạo chữ ký khác cũng đúng toán học (r, n - s, v đảo) -> phải bị chặn
      const sig = ethers.Signature.from(quote.signature);
      const n = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;
      const highS = ethers.toBeHex(n - BigInt(sig.s), 32);
      const malleable = ethers.concat([sig.r, highS, ethers.toBeHex(sig.v === 27 ? 28 : 27, 1)]);
      await expect(pay({ ...quote, signature: malleable })).to.be.revertedWithCustomError(contract, 'InvalidSignature');
    });

    it('Báo giá quá hạn -> bị từ chối (tỉ giá cũ không dùng mãi được)', async () => {
      const quote = await signQuote({ expiresAt: (await now()) + 60n });
      await increaseTime(120);
      await expect(pay(quote)).to.be.revertedWithCustomError(contract, 'QuoteExpired').withArgs(quote.expiresAt);
    });

    it('Mỗi đơn chỉ thanh toán 1 lần', async () => {
      await pay(await signQuote());
      await expect(pay(await signQuote())).to.be.revertedWithCustomError(contract, 'AlreadyPaid').withArgs(KEY);
    });
  });

  describe('Giải ngân và rút tiền', () => {
    it('Tiền đang giữ KHÔNG rút được; đơn hoàn thành -> giải ngân -> chủ shop rút được', async () => {
      await pay(await signQuote());
      await expect(contract.withdraw(shop.address, PRICE))
        .to.be.revertedWithCustomError(contract, 'InsufficientBalance')
        .withArgs(0n, PRICE);

      await expect(contract.releasePayment(KEY)).to.emit(contract, 'PaymentReleased').withArgs(KEY, PRICE);
      expect((await contract.getPayment(KEY))[0]).to.equal(Status.RELEASED);
      expect(await contract.heldTotal()).to.equal(0n);
      expect(await contract.releasedBalance()).to.equal(PRICE);

      await expect(contract.withdraw(shop.address, PRICE)).to.changeEtherBalances([shop, contract], [PRICE, -PRICE]);
      expect(await contract.releasedBalance()).to.equal(0n);
      await expect(contract.releasePayment(KEY)).to.be.revertedWithCustomError(contract, 'NotHeld');
    });

    it('Chỉ chủ shop được giải ngân / hoàn tiền / rút tiền / đổi ví ký', async () => {
      await pay(await signQuote());
      const asStranger = contract.connect(stranger);
      await expect(asStranger.releasePayment(KEY)).to.be.revertedWithCustomError(contract, 'NotOwner');
      await expect(asStranger.refundPayment(KEY, 'x')).to.be.revertedWithCustomError(contract, 'NotOwner');
      await expect(asStranger.withdraw(stranger.address, 1n)).to.be.revertedWithCustomError(contract, 'NotOwner');
      await expect(asStranger.setQuoteSigner(stranger.address)).to.be.revertedWithCustomError(contract, 'NotOwner');
    });
  });

  describe('Hoàn tiền', () => {
    it('Hủy đơn đang giữ tiền -> hoàn đủ về đúng ví khách, không hoàn 2 lần', async () => {
      await pay(await signQuote());
      await expect(contract.refundPayment(KEY, 'Khách hủy đơn'))
        .to.emit(contract, 'PaymentRefunded')
        .withArgs(KEY, customer.address, PRICE, 'Khách hủy đơn');
      expect((await contract.getPayment(KEY))[0]).to.equal(Status.REFUNDED);
      expect(await contract.heldTotal()).to.equal(0n);
      await expect(contract.refundPayment(KEY, 'lần 2')).to.be.revertedWithCustomError(contract, 'NotRefundable');
      // Đơn đã hoàn tiền không thanh toán lại được bằng cùng mã đơn
      await expect(pay(await signQuote())).to.be.revertedWithCustomError(contract, 'AlreadyPaid');
    });

    it('Số dư ví khách tăng đúng bằng số tiền hoàn', async () => {
      await pay(await signQuote());
      await expect(contract.refundPayment(KEY, 'Hết hàng')).to.changeEtherBalances([customer, contract], [PRICE, -PRICE]);
    });

    it('Thu hồi hóa đơn sau khi hoàn thành -> hoàn từ số dư của shop; shop đã rút hết thì báo thiếu số dư', async () => {
      const KEY2 = orderKey('DH-00000002');
      await pay(await signQuote());
      await pay(await signQuote({ key: KEY2 }));
      await contract.releasePayment(KEY);
      await contract.releasePayment(KEY2);

      await expect(contract.refundPayment(KEY, 'Trả hàng')).to.changeEtherBalances([customer], [PRICE]);
      expect(await contract.releasedBalance()).to.equal(PRICE);

      await contract.withdraw(shop.address, PRICE);
      await expect(contract.refundPayment(KEY2, 'Trả hàng'))
        .to.be.revertedWithCustomError(contract, 'InsufficientBalance')
        .withArgs(0n, PRICE);
    });

    it('Đơn chưa thanh toán không hoàn được; lý do hoàn tiền bắt buộc, tối đa 200 byte', async () => {
      await expect(contract.refundPayment(KEY, 'x')).to.be.revertedWithCustomError(contract, 'NotRefundable');
      await pay(await signQuote());
      await expect(contract.refundPayment(KEY, '')).to.be.revertedWithCustomError(contract, 'InvalidInput');
      await expect(contract.refundPayment(KEY, 'a'.repeat(201))).to.be.revertedWithCustomError(contract, 'InvalidInput');
    });
  });

  describe('Đổi ví ký báo giá', () => {
    it('Sau khi đổi, báo giá do ví cũ ký không còn dùng được', async () => {
      await expect(contract.setQuoteSigner(stranger.address))
        .to.emit(contract, 'QuoteSignerChanged')
        .withArgs(shop.address, stranger.address);
      await expect(pay(await signQuote({ signer: shop }))).to.be.revertedWithCustomError(contract, 'InvalidSignature');
      await expect(pay(await signQuote({ signer: stranger }))).to.emit(contract, 'OrderPaid');
    });
  });
});
