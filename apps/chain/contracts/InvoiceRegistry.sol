// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/**
 * @title InvoiceRegistry - Sổ đăng ký hóa đơn điện tử của PP Bookstore
 * @notice Lưu "dấu vân tay" (SHA-256) của file PDF hóa đơn lên blockchain để bất kỳ ai
 *         cũng kiểm tra được hóa đơn có phải do cửa hàng phát hành và có bị sửa hay không.
 *
 * Nguyên tắc:
 * - Chỉ ví cửa hàng (owner) được phát hành / thu hồi. Ai cũng đọc và xác thực được (miễn phí, view).
 * - KHÔNG lưu dữ liệu cá nhân lên chain (tên, SĐT, địa chỉ, email): chỉ lưu khóa đơn đã băm,
 *   mã băm PDF, tổng tiền và thời điểm. Dữ liệu trên blockchain là công khai và không xóa được.
 * - Hóa đơn đã phát hành KHÔNG sửa, KHÔNG xóa. Hủy / hoàn tiền thì ghi thêm giao dịch "thu hồi".
 */
contract InvoiceRegistry {
    struct Invoice {
        bytes32 pdfHash; // SHA-256 của file PDF hóa đơn bản chốt
        uint256 totalAmount; // tổng tiền (VND, số nguyên)
        uint64 issuedAt; // thời điểm phát hành (unix giây); 0 = chưa có
        uint64 revokedAt; // thời điểm thu hồi; 0 = còn hiệu lực
        string revokeReason;
    }

    /// Kết quả xác thực trả về cho trang công khai
    enum VerifyStatus {
        NOT_FOUND, // 0: chưa từng phát hành
        VALID, // 1: đúng file, còn hiệu lực
        REVOKED, // 2: đúng file nhưng đã bị thu hồi
        HASH_MISMATCH // 3: có hóa đơn nhưng file đưa vào khác file đã phát hành (bị sửa / giả)
    }

    uint256 public constant MAX_REASON_LENGTH = 200; // byte (UTF-8)

    address public owner;
    uint256 public invoiceCount;
    mapping(bytes32 => Invoice) private invoices; // khóa = keccak256(mã đơn)

    event InvoiceIssued(bytes32 indexed orderKey, bytes32 pdfHash, uint256 totalAmount, uint64 issuedAt);
    event InvoiceRevoked(bytes32 indexed orderKey, string reason, uint64 revokedAt);
    event OwnershipTransferred(address indexed previousOwner, address indexed newOwner);

    error NotOwner();
    error InvalidInput();
    error AlreadyIssued(bytes32 orderKey);
    error NotIssued(bytes32 orderKey);
    error AlreadyRevoked(bytes32 orderKey);

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    constructor() {
        owner = msg.sender;
        emit OwnershipTransferred(address(0), msg.sender);
    }

    /// @notice Phát hành hóa đơn (mỗi đơn chỉ 1 lần, không ghi đè)
    function issueInvoice(bytes32 orderKey, bytes32 pdfHash, uint256 totalAmount) external onlyOwner {
        if (orderKey == bytes32(0) || pdfHash == bytes32(0)) revert InvalidInput();
        Invoice storage inv = invoices[orderKey];
        if (inv.issuedAt != 0) revert AlreadyIssued(orderKey);

        uint64 nowTs = uint64(block.timestamp);
        inv.pdfHash = pdfHash;
        inv.totalAmount = totalAmount;
        inv.issuedAt = nowTs;
        invoiceCount += 1;
        emit InvoiceIssued(orderKey, pdfHash, totalAmount, nowTs);
    }

    /// @notice Thu hồi hóa đơn đã phát hành (trả hàng / hoàn tiền). Không xóa dữ liệu cũ.
    function revokeInvoice(bytes32 orderKey, string calldata reason) external onlyOwner {
        uint256 len = bytes(reason).length;
        if (len == 0 || len > MAX_REASON_LENGTH) revert InvalidInput();
        Invoice storage inv = invoices[orderKey];
        if (inv.issuedAt == 0) revert NotIssued(orderKey);
        if (inv.revokedAt != 0) revert AlreadyRevoked(orderKey);

        uint64 nowTs = uint64(block.timestamp);
        inv.revokedAt = nowTs;
        inv.revokeReason = reason;
        emit InvoiceRevoked(orderKey, reason, nowTs);
    }

    /// @notice Đọc toàn bộ thông tin 1 hóa đơn (exists = false nếu chưa phát hành)
    function getInvoice(bytes32 orderKey)
        external
        view
        returns (bool exists, bytes32 pdfHash, uint256 totalAmount, uint64 issuedAt, uint64 revokedAt, string memory revokeReason)
    {
        Invoice storage inv = invoices[orderKey];
        return (inv.issuedAt != 0, inv.pdfHash, inv.totalAmount, inv.issuedAt, inv.revokedAt, inv.revokeReason);
    }

    /// @notice Đối chiếu 1 file PDF với hóa đơn đã ghi
    function verify(bytes32 orderKey, bytes32 pdfHash) external view returns (VerifyStatus) {
        Invoice storage inv = invoices[orderKey];
        if (inv.issuedAt == 0) return VerifyStatus.NOT_FOUND;
        if (inv.pdfHash != pdfHash) return VerifyStatus.HASH_MISMATCH;
        if (inv.revokedAt != 0) return VerifyStatus.REVOKED;
        return VerifyStatus.VALID;
    }

    /// @notice Chuyển quyền phát hành sang ví khác (vd: đổi ví cửa hàng)
    function transferOwnership(address newOwner) external onlyOwner {
        if (newOwner == address(0)) revert InvalidInput();
        emit OwnershipTransferred(owner, newOwner);
        owner = newOwner;
    }
}
