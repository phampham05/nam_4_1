/**
 * Bảng mã lỗi - giữ NGUYÊN mã và thông điệp từ ErrorCode.java của bản Spring Boot
 * để frontend hiện tại không phải sửa. Các mã >= 1400 là mã MỚI bổ sung.
 * Mỗi mã gồm: code (mã nghiệp vụ), message (thông điệp), status (HTTP status).
 */
export const ErrorCode = Object.freeze({
  UNCATEGORIZED_EXCEPTION: { code: 9999, message: 'Uncategorized error', status: 500 },
  INVALID_KEY: { code: 1001, message: 'Uncategorized error', status: 400 },
  USER_EXISTED: { code: 1002, message: 'User existed', status: 400 },
  EMAIL_INVALID: { code: 1003, message: 'Email must be at least {min} characters', status: 400 },
  INVALID_PASSWORD: { code: 1004, message: 'Password must be at least {min} characters', status: 400 },
  USER_NOT_EXISTED: { code: 1005, message: 'User not existed', status: 404 },
  UNAUTHENTICATED: { code: 1006, message: 'Unauthenticated', status: 401 },
  UNAUTHORIZED: { code: 1007, message: 'You do not have permission', status: 403 },
  INVALID_DOB: { code: 1008, message: 'Your age must be at least {min}', status: 400 },
  DATABASE_ERROR: { code: 1009, message: 'Database error', status: 500 },
  INVALID_REQUEST_BODY: { code: 1010, message: 'Request body is missing or invalid', status: 400 },
  OUT_OF_STOCK: { code: 1011, message: 'Quantity exceeds available stock', status: 400 },
  BOOK_NOT_FOUND: { code: 1012, message: 'Book not found', status: 404 },
  CART_EMPTY: { code: 1013, message: 'Cart is empty', status: 400 },
  CART_ITEM_NOT_FOUND: { code: 1014, message: 'Cart item not found', status: 404 },
  ORDER_NOT_FOUND: { code: 1015, message: 'Order not found', status: 404 },
  INVALID_PAYMENT_METHOD: { code: 1016, message: 'Invalid payment method', status: 400 },
  PAYMENT_ALREADY_COMPLETED: { code: 1017, message: 'Order payment has already been completed', status: 400 },
  PAYMENT_METHOD_NOT_SUPPORTED: { code: 1018, message: 'Payment method is not supported for this endpoint', status: 400 },
  INVALID_QUANTITY: { code: 1019, message: 'Quantity must be greater than 0', status: 400 },
  BOOK_ID_REQUIRED: { code: 1020, message: 'Book ID is required', status: 400 },
  BOOTSTRAP_CONFIG_MISSING: { code: 1021, message: 'Admin bootstrap configuration is missing', status: 500 },
  ACCOUNT_DISABLED: { code: 1022, message: 'Account is disabled', status: 403 },
  INVALID_CURRENT_PASSWORD: { code: 1023, message: 'Current password is invalid', status: 400 },
  INVALID_NEW_PASSWORD: { code: 1024, message: 'New password must be at least 8 characters', status: 400 },
  INVALID_USER_STATUS: { code: 1025, message: 'User status is invalid', status: 400 },
  CLOUDINARY_NOT_CONFIGURED: { code: 1026, message: 'Cloudinary is not configured', status: 500 },
  CLOUDINARY_UPLOAD_FAILED: { code: 1027, message: 'Cloudinary upload failed', status: 400 },
  ORDER_CANNOT_BE_CANCELLED: { code: 1028, message: 'Order cannot be cancelled at its current status', status: 400 },
  INVALID_ORDER_STATUS: { code: 1029, message: 'Order status is invalid', status: 400 },
  ORDER_STATUS_TRANSITION_NOT_ALLOWED: { code: 1030, message: 'Order status transition is not allowed', status: 400 },
  REVIEW_NOT_FOUND: { code: 1031, message: 'Review not found', status: 404 },
  INVALID_REVIEW_STATUS: { code: 1032, message: 'Review status is invalid', status: 400 },
  REVIEW_ALREADY_EXISTS: { code: 1033, message: 'Review already exists for this book', status: 400 },
  REVIEW_PERMISSION_DENIED: { code: 1034, message: 'You do not have permission to modify this review', status: 403 },
  // ----- Tách 2 khu đăng nhập: khách hàng / quản trị (Giai đoạn 7A) -----
  ADMIN_ACCOUNT_REQUIRED: { code: 1035, message: 'This account cannot sign in to the admin area', status: 403 },
  STAFF_USE_ADMIN_LOGIN: { code: 1036, message: 'Staff accounts must sign in at the admin login page', status: 403 },
  STAFF_CANNOT_PURCHASE: { code: 1037, message: 'Staff accounts cannot buy in the store', status: 403 },

  // ----- Mã mới (bản Node.js) -----
  ROUTE_NOT_FOUND: { code: 1404, message: 'Resource not found', status: 404 },
  TOO_MANY_REQUESTS: { code: 1429, message: 'Too many requests, please try again later', status: 429 },
  INVALID_IMPORT_FILE: { code: 1450, message: 'Import file is invalid or not supported', status: 400 },
  IMPORT_HAS_ERRORS: { code: 1451, message: 'Import file has invalid rows, please fix them first', status: 400 },
  INVALID_IMAGE_FILE: { code: 1452, message: 'Image must be a JPG, PNG or WEBP file of at most 2MB', status: 400 },
  AI_UNAVAILABLE: { code: 1500, message: 'AI service is not available', status: 503 },
  REVIEW_PURCHASE_REQUIRED: { code: 1453, message: 'Only customers who have received this book can review it', status: 403 },

  // ----- Hóa đơn điện tử trên blockchain (Giai đoạn 5B) -----
  INVOICE_NOT_FOUND: { code: 1460, message: 'Invoice has not been created for this order', status: 404 },
  INVOICE_NOT_ISSUABLE: { code: 1461, message: 'Only completed orders can be issued on the blockchain', status: 400 },
  INVOICE_NOT_REVOCABLE: { code: 1462, message: 'Only invoices issued on the blockchain can be revoked', status: 400 },
  INVOICE_ALREADY_REVOKED: { code: 1463, message: 'Invoice has already been revoked', status: 400 },
  INVOICE_CHAIN_CONFLICT: { code: 1464, message: 'The blockchain already holds a different invoice for this order code', status: 409 },
  CHAIN_NOT_CONFIGURED: { code: 1501, message: 'Blockchain is not configured', status: 503 },
  CHAIN_UNAVAILABLE: { code: 1502, message: 'Blockchain is not available', status: 503 },
  CHAIN_CONTRACT_MISSING: { code: 1503, message: 'Invoice contract was not found on the blockchain', status: 503 },
  CHAIN_NOT_OWNER: { code: 1504, message: 'Server wallet is not allowed to write invoices', status: 503 },
  // ----- Webhook thanh toán SePay 
  SEPAY_NOT_CONFIGURED: { code: 1601, message: 'SePay webhook is not configured', status: 503 },
  SEPAY_UNAUTHORIZED: { code: 1602, message: 'Invalid SePay webhook signature', status: 401 },
  SEPAY_INVALID_PAYLOAD: { code: 1603, message: 'Invalid SePay webhook payload', status: 400 },
  // ----- Thanh toán ETH qua MetaMask 
  CRYPTO_NOT_CONFIGURED: { code: 1701, message: 'ETH payment is not configured', status: 503 },
  CRYPTO_ORDER_NOT_PAYABLE: { code: 1702, message: 'This order cannot be paid with ETH now', status: 400 },
  CRYPTO_PAYMENT_NOT_FOUND: { code: 1703, message: 'No ETH payment found on the blockchain for this order yet', status: 409 },
  CRYPTO_PAYMENT_MISMATCH: { code: 1704, message: 'On-chain payment does not match this order', status: 409 },
  // ----- Xác thực 2 lớp TOTP (Giai đoạn 6B)
  MFA_INVALID_CODE: { code: 1801, message: 'Two-factor code is invalid', status: 400 },
  MFA_CHALLENGE_INVALID: { code: 1802, message: 'Two-factor sign-in session is invalid or expired, please sign in again', status: 401 },
  MFA_LOCKED: { code: 1803, message: 'Too many wrong two-factor codes, please try again later', status: 429 },
  MFA_ALREADY_ENABLED: { code: 1804, message: 'Two-factor authentication is already enabled', status: 400 },
  MFA_NOT_ENABLED: { code: 1805, message: 'Two-factor authentication is not enabled', status: 400 },
  MFA_SETUP_NOT_STARTED: { code: 1806, message: 'Two-factor setup has not been started', status: 400 },
  MFA_REQUIRED_FOR_ADMIN: { code: 1807, message: 'Two-factor authentication is mandatory for ADMIN accounts', status: 403 },
  MFA_SETUP_REQUIRED: { code: 1808, message: 'ADMIN accounts must set up two-factor authentication before signing in', status: 403 },
});

/** Kiểm tra một chuỗi có phải tên mã lỗi hợp lệ không, vd: 'BOOK_NOT_FOUND' */
export function isErrorCodeKey(value) {
  return Object.hasOwn(ErrorCode, value);
}
