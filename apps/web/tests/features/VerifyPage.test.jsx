import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { sha256OfFile } from '../../src/features/verify/fileHash.js';
import { recognizeInvoiceImage } from '../../src/features/verify/invoiceOcr.js';
import VerifyPage, { compareOcrWithChain } from '../../src/features/verify/VerifyPage.jsx';
import { verifyApi } from '../../src/features/verify/verifyApi.js';

vi.mock('../../src/features/verify/verifyApi.js', () => ({ verifyApi: { lookup: vi.fn(), verifyHash: vi.fn() } }));
vi.mock('../../src/features/verify/fileHash.js', () => ({ sha256OfFile: vi.fn() }));
vi.mock('../../src/features/verify/invoiceOcr.js', async (importOriginal) => ({ ...(await importOriginal()), recognizeInvoiceImage: vi.fn() }));

const HASH = 'a'.repeat(64);
const ISSUED = {
  orderCode: 'DH-B9688D6A',
  status: 'ISSUED',
  storeName: 'PP Bookstore',
  totalAmount: 796000,
  issuedAt: '2026-12-22T05:00:00Z',
  revokedAt: null,
  revokeReason: null,
  pdfSha256: HASH,
  txHash: `0x${'1'.repeat(64)}`,
  blockNumber: 2,
  contractAddress: '0x5FbDB2315678afecb367f032d93F642f64180aa3',
  chainId: 31337,
};

const renderAt = (path) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/verify" element={<VerifyPage />} />
        <Route path="/verify/:code" element={<VerifyPage />} />
      </Routes>
    </MemoryRouter>,
  );

const chooseFile = (file) => fireEvent.change(screen.getByLabelText('Chọn file hóa đơn'), { target: { files: [file] } });

describe('Trang xác thực hóa đơn công khai', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    verifyApi.lookup.mockResolvedValue(ISSUED);
  });

  it('Mở từ mã QR (/verify/:code): tự tra cứu blockchain và hiện thông tin, không có dữ liệu cá nhân', async () => {
    renderAt('/verify/dh-b9688d6a');
    expect(await screen.findByText('Hóa đơn đã được ghi trên blockchain')).toBeInTheDocument();
    expect(verifyApi.lookup).toHaveBeenCalledWith('DH-B9688D6A');
    expect(screen.getByText('796.000 ₫')).toBeInTheDocument();
    expect(screen.getByLabelText('Mã đơn')).toHaveValue('DH-B9688D6A');
  });

  it('Mã đơn sai định dạng -> báo lỗi, không gọi API', async () => {
    renderAt('/verify');
    fireEvent.change(screen.getByLabelText('Mã đơn'), { target: { value: 'DH-12' } });
    fireEvent.click(screen.getByRole('button', { name: 'Tra cứu' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('DH-');
    expect(verifyApi.lookup).not.toHaveBeenCalled();
  });

  it('Tải PDF: băm trong trình duyệt, chỉ gửi mã băm; đúng file -> "Hóa đơn hợp lệ"', async () => {
    sha256OfFile.mockResolvedValue(HASH);
    verifyApi.verifyHash.mockResolvedValue({ ...ISSUED, status: 'VALID', uploadedSha256: HASH });
    renderAt('/verify/DH-B9688D6A');
    await screen.findByText('Hóa đơn đã được ghi trên blockchain');

    chooseFile(new File(['%PDF-1.7'], 'hoa-don-DH-B9688D6A.pdf', { type: 'application/pdf' }));
    expect(await screen.findByText('Hóa đơn hợp lệ')).toBeInTheDocument();
    expect(verifyApi.verifyHash).toHaveBeenCalledWith({ orderCode: 'DH-B9688D6A', pdfSha256: HASH });
  });

  it('Tải PDF đã bị sửa -> "File không khớp với bản gốc"', async () => {
    sha256OfFile.mockResolvedValue('b'.repeat(64));
    verifyApi.verifyHash.mockResolvedValue({ ...ISSUED, status: 'HASH_MISMATCH', uploadedSha256: 'b'.repeat(64) });
    renderAt('/verify');
    chooseFile(new File(['%PDF-sua'], 'hoa-don.pdf', { type: 'application/pdf' }));
    expect(await screen.findByText('File không khớp với bản gốc')).toBeInTheDocument();
    // Chưa nhập mã đơn -> server tự tìm theo mã băm
    expect(verifyApi.verifyHash).toHaveBeenCalledWith({ orderCode: undefined, pdfSha256: 'b'.repeat(64) });
  });

  it('Ảnh chụp: AI đọc mã đơn + tổng tiền rồi tự đối chiếu; sai tổng tiền -> báo không khớp', async () => {
    recognizeInvoiceImage.mockResolvedValue({ text: '...', orderCode: 'DH-B9688D6A', total: 796000 });
    renderAt('/verify');
    chooseFile(new File(['png'], 'anh-hoa-don.png', { type: 'image/png' }));
    expect(await screen.findByText('Nội dung trên ảnh khớp với blockchain')).toBeInTheDocument();
    expect(screen.getByDisplayValue('796000')).toBeInTheDocument();

    // Người dùng sửa lại số AI đọc -> đối chiếu lại
    fireEvent.change(screen.getByDisplayValue('796000'), { target: { value: '1796000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Đối chiếu với blockchain' }));
    expect(await screen.findByText('Tổng tiền trên ảnh KHÔNG khớp với blockchain')).toBeInTheDocument();
  });

  it('Đang kiểm tra đơn A mà tải ảnh hóa đơn đơn B -> báo không khớp, dù ảnh B là thật', async () => {
    verifyApi.lookup.mockImplementation(async (code) => (code === 'DH-ACEA9EBB' ? { ...ISSUED, orderCode: 'DH-ACEA9EBB', totalAmount: 128000 } : ISSUED));
    recognizeInvoiceImage.mockResolvedValue({ text: '...', orderCode: 'DH-B9688D6A', total: 796000 });
    renderAt('/verify/DH-ACEA9EBB');
    await screen.findByText('Hóa đơn đã được ghi trên blockchain');

    chooseFile(new File(['png'], 'anh-don-khac.png', { type: 'image/png' }));
    expect(await screen.findByText('Ảnh không phải hóa đơn của mã đơn đang kiểm tra')).toBeInTheDocument();
    expect(screen.queryByText('Nội dung trên ảnh khớp với blockchain')).not.toBeInTheDocument();
  });

  it('Đang kiểm tra đơn A mà tải PDF thật của đơn B -> "không khớp" và nói rõ là hóa đơn của đơn B', async () => {
    sha256OfFile.mockResolvedValue(HASH);
    verifyApi.verifyHash.mockImplementation(async ({ orderCode }) =>
      orderCode ? { ...ISSUED, orderCode, status: 'HASH_MISMATCH', uploadedSha256: HASH } : { ...ISSUED, status: 'VALID', uploadedSha256: HASH },
    );
    renderAt('/verify/DH-ACEA9EBB');
    await screen.findByText('Hóa đơn đã được ghi trên blockchain');

    chooseFile(new File(['%PDF'], 'hoa-don-DH-B9688D6A.pdf', { type: 'application/pdf' }));
    expect(await screen.findByText('File không khớp với bản gốc')).toBeInTheDocument();
    expect(screen.getAllByText(/DH-B9688D6A/).length).toBeGreaterThan(0);
    expect(screen.getByText(/không phải hóa đơn/)).toBeInTheDocument();
  });

  it('Không nhận file lạ', async () => {
    renderAt('/verify');
    chooseFile(new File(['x'], 'virus.exe', { type: 'application/x-msdownload' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Chỉ nhận file PDF');
    await waitFor(() => expect(sha256OfFile).not.toHaveBeenCalled());
  });
});

describe('So kết quả OCR với blockchain', () => {
  it('Các trường hợp: khớp / lệch / không đọc được tổng / đã thu hồi / không có', () => {
    expect(compareOcrWithChain('796.000', ISSUED).tone).toBe('green');
    expect(compareOcrWithChain('790000', ISSUED).tone).toBe('red');
    expect(compareOcrWithChain('', ISSUED).tone).toBe('amber');
    expect(compareOcrWithChain('796000', { ...ISSUED, status: 'REVOKED' }).title).toBe('Hóa đơn đã bị thu hồi');
    expect(compareOcrWithChain('796000', { orderCode: 'DH-00000000', status: 'NOT_FOUND' }).tone).toBe('red');
    // Ảnh của đơn khác với mã đang kiểm tra
    expect(compareOcrWithChain('796000', ISSUED, 'DH-ACEA9EBB').title).toBe('Ảnh không phải hóa đơn của mã đơn đang kiểm tra');
    expect(compareOcrWithChain('796000', ISSUED, 'DH-B9688D6A').tone).toBe('green');
  });
});
