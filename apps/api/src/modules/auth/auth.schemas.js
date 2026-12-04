import { z } from 'zod';

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().min(1).max(255),
  password: z.string().min(1).max(200),
});

export const introspectSchema = z.object({
  token: z.string().min(1).max(4096),
});

// Đăng ký và đổi mật khẩu dùng chung schema với module users
export { changePasswordSchema, registerSchema } from '../users/user.schemas.js';
