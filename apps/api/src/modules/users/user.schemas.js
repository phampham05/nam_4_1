import { z } from 'zod';

/** Tính số tuổi tròn từ chuỗi 'YYYY-MM-DD' */
export function ageInYears(isoDate, today = new Date()) {
  const [y, m, d] = isoDate.split('-').map(Number);
  let age = today.getFullYear() - (y ?? 0);
  const beforeBirthday =
    today.getMonth() + 1 < (m ?? 1) || (today.getMonth() + 1 === m && today.getDate() < (d ?? 1));
  if (beforeBirthday) age -= 1;
  return age;
}

// Quy tắc giữ nguyên bản Java: email >= 4 ký tự, mật khẩu >= 6 ký tự, tuổi >= 10
export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(4, 'EMAIL_INVALID:min=4')
  .max(255)
  .email('Email is invalid');

// bcrypt chỉ dùng 72 byte đầu của mật khẩu -> giới hạn 72
export const passwordSchema = z
  .string()
  .min(6, 'INVALID_PASSWORD:min=6')
  .max(72, 'Password must be at most 72 characters');

const optionalText = (max) => z.string().trim().max(max).nullish();

export const dobSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date of birth must be in format YYYY-MM-DD')
  .refine((value) => ageInYears(value) >= 10, 'INVALID_DOB:min=10')
  .nullish();

const roleNames = z.array(z.string().trim().toUpperCase().min(1).max(50)).max(10);

/** Đăng ký (khách tự tạo tài khoản) - KHÔNG có roles */
export const registerSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  fullName: optionalText(255),
  dob: dobSchema,
});

/** Admin tạo tài khoản - được chọn roles */
export const createUserSchema = registerSchema.extend({
  roles: roleNames.optional(),
});

/** Admin sửa tài khoản (giống UserUpdateRequest.java: chỉ đổi fullName + roles) */
export const updateUserSchema = z.object({
  fullName: optionalText(255),
  phone: z.string().trim().max(20).regex(/^[0-9+\-\s]*$/, 'Phone number is invalid').nullish(),
  address: optionalText(255),
  password: passwordSchema.optional(), // đặt lại mật khẩu (bỏ trống = giữ nguyên)
  roles: roleNames.optional(),
});

/** Người dùng tự sửa hồ sơ (giống UpdateMyInfoRequest.java) */
export const updateMyInfoSchema = z.object({
  fullName: optionalText(255),
  phone: z
    .string()
    .trim()
    .max(20)
    .regex(/^[0-9+\-\s]*$/, 'Phone number is invalid')
    .nullish(),
  address: optionalText(255),
  bio: optionalText(255),
  twoFactorEnabled: z.boolean().nullish(),
});

export const updateStatusSchema = z.object({
  status: z
    .string({ message: 'INVALID_USER_STATUS' })
    .trim()
    .toUpperCase()
    .refine((value) => value === 'ACTIVE' || value === 'DISABLED', 'INVALID_USER_STATUS'),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string({ message: 'INVALID_CURRENT_PASSWORD' }).min(1, 'INVALID_CURRENT_PASSWORD'),
  newPassword: z
    .string({ message: 'INVALID_NEW_PASSWORD' })
    .min(6, 'INVALID_NEW_PASSWORD')
    .max(72, 'Password must be at most 72 characters'),
});

