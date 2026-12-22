import { expect } from 'chai';
import hre from 'hardhat';

const { ethers } = hre;

// Giống cách API sẽ dùng: khóa đơn = keccak256(mã đơn), hash PDF = SHA-256 của file
const orderKey = (code) => ethers.keccak256(ethers.toUtf8Bytes(code));
const sha256 = (text) => ethers.sha256(ethers.toUtf8Bytes(text));
const Status = { NOT_FOUND: 0n, VALID: 1n, REVOKED: 2n, HASH_MISMATCH: 3n };

const KEY = orderKey('DH-15513C74');
const PDF = sha256('noi dung file pdf hoa don');
const TOTAL = 152000n;
const any = () => true; // bỏ qua so sánh tham số thời gian trong event
const latestTime = async () => BigInt((await ethers.provider.getBlock('latest')).timestamp);

describe('InvoiceRegistry', () => {
  let registry;
  let shop; // ví cửa hàng (owner)
  let stranger; // ví người lạ

  beforeEach(async () => {
    [shop, stranger] = await ethers.getSigners();
    registry = await ethers.deployContract('InvoiceRegistry');
    await registry.waitForDeployment();
  });

  describe('Khởi tạo', () => {
    it('Ví deploy là chủ sở hữu, chưa có hóa đơn nào', async () => {
      expect(await registry.owner()).to.equal(shop.address);
      expect(await registry.invoiceCount()).to.equal(0n);
    });
  });

  describe('Phát hành hóa đơn', () => {
    it('Lưu đúng dữ liệu, tăng bộ đếm và phát event InvoiceIssued', async () => {
      await expect(registry.issueInvoice(KEY, PDF, TOTAL)).to.emit(registry, 'InvoiceIssued').withArgs(KEY, PDF, TOTAL, any);

      const [exists, pdfHash, totalAmount, issuedAt, revokedAt, reason] = await registry.getInvoice(KEY);
      expect(exists).to.equal(true);
      expect(pdfHash).to.equal(PDF);
      expect(totalAmount).to.equal(TOTAL);
      expect(issuedAt).to.equal(await latestTime());
      expect(revokedAt).to.equal(0n);
      expect(reason).to.equal('');
      expect(await registry.invoiceCount()).to.equal(1n);
    });

    it('Người lạ không được phát hành', async () => {
      await expect(registry.connect(stranger).issueInvoice(KEY, PDF, TOTAL)).to.be.revertedWithCustomError(registry, 'NotOwner');
    });

    it('Không phát hành 2 lần cho cùng 1 đơn (không ghi đè được hóa đơn cũ)', async () => {
      await registry.issueInvoice(KEY, PDF, TOTAL);
      await expect(registry.issueInvoice(KEY, sha256('file khac'), 1n))
        .to.be.revertedWithCustomError(registry, 'AlreadyIssued')
        .withArgs(KEY);
      const [, pdfHash] = await registry.getInvoice(KEY);
      expect(pdfHash).to.equal(PDF);
    });

    it('Từ chối khóa đơn hoặc hash rỗng', async () => {
      await expect(registry.issueInvoice(ethers.ZeroHash, PDF, TOTAL)).to.be.revertedWithCustomError(registry, 'InvalidInput');
      await expect(registry.issueInvoice(KEY, ethers.ZeroHash, TOTAL)).to.be.revertedWithCustomError(registry, 'InvalidInput');
    });

    it('Đơn chưa phát hành: exists = false', async () => {
      const [exists, , , issuedAt] = await registry.getInvoice(orderKey('DH-KHONGCO'));
      expect(exists).to.equal(false);
      expect(issuedAt).to.equal(0n);
    });
  });

  describe('Xác thực', () => {
    it('NOT_FOUND / VALID / HASH_MISMATCH', async () => {
      expect(await registry.verify(KEY, PDF)).to.equal(Status.NOT_FOUND);
      await registry.issueInvoice(KEY, PDF, TOTAL);
      expect(await registry.verify(KEY, PDF)).to.equal(Status.VALID);
      expect(await registry.verify(KEY, sha256('file da bi sua'))).to.equal(Status.HASH_MISMATCH);
    });

    it('Hóa đơn đã thu hồi: đúng file -> REVOKED, file khác -> vẫn HASH_MISMATCH', async () => {
      await registry.issueInvoice(KEY, PDF, TOTAL);
      await registry.revokeInvoice(KEY, 'Khách trả hàng');
      expect(await registry.verify(KEY, PDF)).to.equal(Status.REVOKED);
      expect(await registry.verify(KEY, sha256('file gia'))).to.equal(Status.HASH_MISMATCH);
    });

    it('Người lạ vẫn xác thực được (hàm view công khai)', async () => {
      await registry.issueInvoice(KEY, PDF, TOTAL);
      expect(await registry.connect(stranger).verify(KEY, PDF)).to.equal(Status.VALID);
    });
  });

  describe('Thu hồi hóa đơn', () => {
    beforeEach(async () => {
      await registry.issueInvoice(KEY, PDF, TOTAL);
    });

    it('Ghi thời điểm + lý do, phát event InvoiceRevoked, giữ nguyên dữ liệu phát hành', async () => {
      await expect(registry.revokeInvoice(KEY, 'Hoàn tiền cho khách')).to.emit(registry, 'InvoiceRevoked').withArgs(KEY, 'Hoàn tiền cho khách', any);
      const [exists, pdfHash, totalAmount, , revokedAt, reason] = await registry.getInvoice(KEY);
      expect(exists).to.equal(true);
      expect(pdfHash).to.equal(PDF);
      expect(totalAmount).to.equal(TOTAL);
      expect(revokedAt).to.equal(await latestTime());
      expect(reason).to.equal('Hoàn tiền cho khách');
    });

    it('Người lạ không được thu hồi', async () => {
      await expect(registry.connect(stranger).revokeInvoice(KEY, 'x')).to.be.revertedWithCustomError(registry, 'NotOwner');
    });

    it('Không thu hồi 2 lần, không thu hồi đơn chưa phát hành', async () => {
      await registry.revokeInvoice(KEY, 'Trả hàng');
      await expect(registry.revokeInvoice(KEY, 'Lần 2')).to.be.revertedWithCustomError(registry, 'AlreadyRevoked').withArgs(KEY);
      const other = orderKey('DH-KHAC');
      await expect(registry.revokeInvoice(other, 'Trả hàng')).to.be.revertedWithCustomError(registry, 'NotIssued').withArgs(other);
    });

    it('Lý do bắt buộc và tối đa 200 byte', async () => {
      await expect(registry.revokeInvoice(KEY, '')).to.be.revertedWithCustomError(registry, 'InvalidInput');
      await expect(registry.revokeInvoice(KEY, 'a'.repeat(201))).to.be.revertedWithCustomError(registry, 'InvalidInput');
      await expect(registry.revokeInvoice(KEY, 'a'.repeat(200))).to.emit(registry, 'InvoiceRevoked');
    });
  });

  describe('Chuyển quyền', () => {
    it('Chủ mới phát hành được, chủ cũ thì không', async () => {
      await expect(registry.transferOwnership(stranger.address)).to.emit(registry, 'OwnershipTransferred').withArgs(shop.address, stranger.address);
      await expect(registry.issueInvoice(KEY, PDF, TOTAL)).to.be.revertedWithCustomError(registry, 'NotOwner');
      await expect(registry.connect(stranger).issueInvoice(KEY, PDF, TOTAL)).to.emit(registry, 'InvoiceIssued');
    });

    it('Không chuyển cho địa chỉ 0, người lạ không chuyển được', async () => {
      await expect(registry.transferOwnership(ethers.ZeroAddress)).to.be.revertedWithCustomError(registry, 'InvalidInput');
      await expect(registry.connect(stranger).transferOwnership(stranger.address)).to.be.revertedWithCustomError(registry, 'NotOwner');
    });
  });
});
