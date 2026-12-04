import bcrypt from 'bcryptjs';

/** Cost 10 giống BCryptPasswordEncoder(10) của bản Java -> mật khẩu cũ trong DB vẫn dùng được */
const BCRYPT_COST = 10;

export function hashPassword(raw) {
  return bcrypt.hash(raw, BCRYPT_COST);
}

export function verifyPassword(raw, hash) {
  return bcrypt.compare(raw, hash);
}

/**
 * Hash giả dùng khi email không tồn tại: vẫn chạy bcrypt.compare để thời gian phản hồi
 * giống hệt trường hợp sai mật khẩu -> kẻ tấn công không đoán được email nào đã đăng ký.
 */
export const DUMMY_PASSWORD_HASH = bcrypt.hashSync('np-bookstore-dummy-password', BCRYPT_COST);
