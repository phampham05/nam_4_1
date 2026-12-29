// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/**
 * @title OrderPayment - Thanh toán đơn hàng PP Bookstore bằng ETH (ví MetaMask), có giữ tiền (escrow)
 * @notice Giai đoạn 7C. Luồng:
 *   1. Khách kết nối MetaMask -> API tính số wei theo tỉ giá demo và KÝ báo giá bằng ví cửa hàng (ECDSA secp256k1).
 *   2. Khách gọi payOrder() kèm đúng số ETH + chữ ký. Contract tự kiểm chữ ký (ecrecover), số tiền, hạn báo giá
 *      -> sai bất kỳ điều gì thì giao dịch bị từ chối, tiền không rời ví khách.
 *   3. Tiền bị KHÓA trong contract (HELD) cho tới khi đơn Hoàn thành:
 *      - Hoàn thành  -> releasePayment(): tiền chuyển sang số dư chủ shop rút được (RELEASED)
 *      - Hủy đơn     -> refundPayment(): hoàn đủ về đúng ví đã trả (REFUNDED)
 *      - Thu hồi hóa đơn sau khi Hoàn thành -> refundPayment(): hoàn từ số dư của shop
 *   4. Chủ shop rút phần đã RELEASED bằng withdraw(). Tiền đang giữ của đơn chưa xong KHÔNG rút được.
 *
 * Không lưu dữ liệu cá nhân: đơn chỉ được nhận diện bằng orderKey = keccak256(mã đơn) giống InvoiceRegistry.
 */
contract OrderPayment {
    enum PaymentStatus {
        NONE, // 0: chưa thanh toán
        HELD, // 1: đã trả, tiền đang được contract giữ
        RELEASED, // 2: đơn hoàn thành, tiền đã chuyển sang số dư của shop
        REFUNDED // 3: đã hoàn tiền cho khách
    }

    struct Payment {
        address payer; // ví đã trả tiền (nhận lại tiền khi hoàn)
        uint128 amount; // số wei đã trả
        uint64 paidAt; // thời điểm trả (unix giây)
        PaymentStatus status;
    }

    /// Nửa bậc của đường cong secp256k1: chữ ký có s lớn hơn số này bị từ chối (chống "chữ ký dễ biến dạng")
    uint256 private constant HALF_CURVE_ORDER = 0x7fffffffffffffffffffffffffffffff5d576e7357a4501ddfe92f46681b20a0;
    uint256 public constant MAX_REASON_LENGTH = 200; // byte (UTF-8)

    address public owner; // ví cửa hàng: giải ngân, hoàn tiền, rút tiền
    address public quoteSigner; // ví ký báo giá (ví server API), có thể trùng owner
    uint256 public heldTotal; // tổng wei đang giữ cho các đơn chưa xong
    uint256 public releasedBalance; // tổng wei shop được rút
    uint256 public paymentCount;
    mapping(bytes32 => Payment) private payments; // khóa = keccak256(mã đơn)

    bool private locked; // chống reentrancy khi chuyển ETH ra ngoài

    event OrderPaid(bytes32 indexed orderKey, address indexed payer, uint256 amount, uint64 paidAt);
    event PaymentReleased(bytes32 indexed orderKey, uint256 amount);
    event PaymentRefunded(bytes32 indexed orderKey, address indexed payer, uint256 amount, string reason);
    event Withdrawn(address indexed to, uint256 amount);
    event QuoteSignerChanged(address indexed previousSigner, address indexed newSigner);
    event OwnershipTransferred(address indexed previousOwner, address indexed newOwner);

    error NotOwner();
    error InvalidInput();
    error AlreadyPaid(bytes32 orderKey);
    error QuoteExpired(uint256 expiresAt);
    error WrongAmount(uint256 expected, uint256 received);
    error InvalidSignature();
    error NotHeld(bytes32 orderKey);
    error NotRefundable(bytes32 orderKey);
    error InsufficientBalance(uint256 available, uint256 requested);
    error TransferFailed();
    error Reentrancy();

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    modifier nonReentrant() {
        if (locked) revert Reentrancy();
        locked = true;
        _;
        locked = false;
    }

    constructor(address signer) {
        if (signer == address(0)) revert InvalidInput();
        owner = msg.sender;
        quoteSigner = signer;
        emit OwnershipTransferred(address(0), msg.sender);
        emit QuoteSignerChanged(address(0), signer);
    }

    // ===================== Khách thanh toán =====================

    /**
     * @notice Thanh toán 1 đơn bằng báo giá đã được cửa hàng ký.
     * @param orderKey  keccak256(mã đơn)
     * @param amountWei số wei phải trả (msg.value phải ĐÚNG bằng số này)
     * @param expiresAt báo giá hết hạn lúc nào (unix giây) -> tỉ giá cũ không dùng mãi được
     * @param signature chữ ký 65 byte của quoteSigner trên quoteHash(...)
     */
    function payOrder(bytes32 orderKey, uint256 amountWei, uint256 expiresAt, bytes calldata signature) external payable {
        if (orderKey == bytes32(0) || amountWei == 0 || amountWei > type(uint128).max) revert InvalidInput();
        Payment storage p = payments[orderKey];
        if (p.status != PaymentStatus.NONE) revert AlreadyPaid(orderKey);
        if (block.timestamp > expiresAt) revert QuoteExpired(expiresAt);
        if (msg.value != amountWei) revert WrongAmount(amountWei, msg.value);

        bytes32 digest = toEthSignedMessageHash(quoteHash(orderKey, msg.sender, amountWei, expiresAt));
        if (recoverSigner(digest, signature) != quoteSigner) revert InvalidSignature();

        uint64 nowTs = uint64(block.timestamp);
        p.payer = msg.sender;
        p.amount = uint128(amountWei);
        p.paidAt = nowTs;
        p.status = PaymentStatus.HELD;
        heldTotal += amountWei;
        paymentCount += 1;
        emit OrderPaid(orderKey, msg.sender, amountWei, nowTs);
    }

    /**
     * @notice Nội dung báo giá được ký. Gắn chặt với: chain, địa chỉ contract này, đơn, ví người trả, số tiền, hạn.
     *         -> không dùng lại được chữ ký cho chain khác, contract khác, đơn khác hay ví khác.
     */
    function quoteHash(bytes32 orderKey, address payer, uint256 amountWei, uint256 expiresAt) public view returns (bytes32) {
        return keccak256(abi.encode(block.chainid, address(this), orderKey, payer, amountWei, expiresAt));
    }

    // ===================== Cửa hàng xử lý tiền =====================

    /// @notice Đơn hoàn thành -> mở khóa tiền thành số dư của shop
    function releasePayment(bytes32 orderKey) external onlyOwner {
        Payment storage p = payments[orderKey];
        if (p.status != PaymentStatus.HELD) revert NotHeld(orderKey);
        p.status = PaymentStatus.RELEASED;
        heldTotal -= p.amount;
        releasedBalance += p.amount;
        emit PaymentReleased(orderKey, p.amount);
    }

    /**
     * @notice Hoàn tiền về ví đã trả.
     *         - HELD (đơn bị hủy trước khi hoàn thành): lấy từ tiền đang giữ
     *         - RELEASED (thu hồi hóa đơn sau khi hoàn thành): lấy từ số dư của shop
     */
    function refundPayment(bytes32 orderKey, string calldata reason) external onlyOwner nonReentrant {
        uint256 len = bytes(reason).length;
        if (len == 0 || len > MAX_REASON_LENGTH) revert InvalidInput();
        Payment storage p = payments[orderKey];
        uint256 amount = p.amount;

        // Checks - Effects - Interactions: cập nhật trạng thái TRƯỚC khi chuyển ETH ra ngoài
        if (p.status == PaymentStatus.HELD) {
            heldTotal -= amount;
        } else if (p.status == PaymentStatus.RELEASED) {
            if (releasedBalance < amount) revert InsufficientBalance(releasedBalance, amount);
            releasedBalance -= amount;
        } else {
            revert NotRefundable(orderKey);
        }
        p.status = PaymentStatus.REFUNDED;
        emit PaymentRefunded(orderKey, p.payer, amount, reason);

        (bool ok, ) = payable(p.payer).call{value: amount}('');
        if (!ok) revert TransferFailed();
    }

    /// @notice Chủ shop rút tiền đã được giải ngân (không đụng tới tiền đang giữ)
    function withdraw(address payable to, uint256 amount) external onlyOwner nonReentrant {
        if (to == address(0) || amount == 0) revert InvalidInput();
        if (amount > releasedBalance) revert InsufficientBalance(releasedBalance, amount);
        releasedBalance -= amount;
        emit Withdrawn(to, amount);

        (bool ok, ) = to.call{value: amount}('');
        if (!ok) revert TransferFailed();
    }

    // ===================== Đọc dữ liệu =====================

    function getPayment(bytes32 orderKey)
        external
        view
        returns (PaymentStatus status, address payer, uint256 amount, uint64 paidAt)
    {
        Payment storage p = payments[orderKey];
        return (p.status, p.payer, p.amount, p.paidAt);
    }

    // ===================== Quản trị =====================

    function setQuoteSigner(address newSigner) external onlyOwner {
        if (newSigner == address(0)) revert InvalidInput();
        emit QuoteSignerChanged(quoteSigner, newSigner);
        quoteSigner = newSigner;
    }

    function transferOwnership(address newOwner) external onlyOwner {
        if (newOwner == address(0)) revert InvalidInput();
        emit OwnershipTransferred(owner, newOwner);
        owner = newOwner;
    }

    // ===================== Chữ ký ECDSA (tự viết, không dùng thư viện ngoài) =====================

    /// @dev Chuẩn EIP-191: giống MetaMask / ethers `signMessage(bytes32)` -> "\x19Ethereum Signed Message:\n32" + hash
    function toEthSignedMessageHash(bytes32 hash) internal pure returns (bytes32) {
        return keccak256(abi.encodePacked('\x19Ethereum Signed Message:\n32', hash));
    }

    /// @dev Khôi phục địa chỉ ví đã ký từ chữ ký 65 byte (r, s, v). Sai định dạng -> address(0).
    function recoverSigner(bytes32 digest, bytes calldata signature) internal pure returns (address) {
        if (signature.length != 65) return address(0);
        bytes32 r = bytes32(signature[0:32]);
        bytes32 s = bytes32(signature[32:64]);
        uint8 v = uint8(signature[64]);
        if (v < 27) v += 27;
        if (v != 27 && v != 28) return address(0);
        if (uint256(s) > HALF_CURVE_ORDER) return address(0);
        return ecrecover(digest, v, r, s);
    }
}
