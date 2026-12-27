/**
 * Băm SHA-256 file ngay trong trình duyệt (Web Crypto API).
 * File KHÔNG được tải lên server -> hóa đơn (có tên, SĐT, địa chỉ khách) không rời máy người dùng.
 */
export async function sha256OfFile(file) {
  const buffer = await file.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}
