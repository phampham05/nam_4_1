import { describe, expect, it } from 'vitest';
import { mapError } from '../../src/middlewares/error-handler.js';
import { ageInYears, registerSchema, updateStatusSchema } from '../../src/modules/users/user.schemas.js';

const errorOf = (input, schema = registerSchema) => {
  const result = schema.safeParse(input);
  expect(result.success).toBe(false);
  return mapError(result.error).body;
};

describe('Validation đăng ký (unit)', () => {
  it('Dữ liệu hợp lệ -> email được chuẩn hóa chữ thường, field lạ bị loại bỏ', () => {
    const data = registerSchema.parse({
      email: '  KHACH@Example.COM ',
      password: 'Secret123',
      fullName: 'Khách',
      roles: ['ADMIN'],
      status: 'DISABLED',
    });
    expect(data.email).toBe('khach@example.com');
    expect(data).not.toHaveProperty('roles');
    expect(data).not.toHaveProperty('status');
  });

  it('Mật khẩu mới < 8 ký tự -> 1004', () => {
    expect(errorOf({ email: 'abcd@x.vn', password: 'Ab12345' })).toEqual({
      code: 1004,
      message: 'Password must be at least 8 characters',
    });
  });

  it('Mật khẩu mới phải có cả chữ và số (chặn mật khẩu dễ đoán như 12345678, password)', () => {
    expect(errorOf({ email: 'abcd@x.vn', password: '12345678' })).toEqual({ code: 1001, message: 'Password must contain at least one letter' });
    expect(errorOf({ email: 'abcd@x.vn', password: 'password' })).toEqual({ code: 1001, message: 'Password must contain at least one digit' });
    expect(registerSchema.safeParse({ email: 'abcd@x.vn', password: 'Mậtkhẩu2026' }).success).toBe(true);
  });

  it('Email < 4 ký tự -> 1003', () => {
    expect(errorOf({ email: 'a@b', password: 'Secret123' }).code).toBe(1003);
  });

  it('Dưới 10 tuổi -> 1008', () => {
    const lastYear = `${new Date().getFullYear() - 1}-01-01`;
    expect(errorOf({ email: 'abcd@x.vn', password: 'Secret123', dob: lastYear })).toEqual({
      code: 1008,
      message: 'Your age must be at least 10',
    });
  });

  it('Tính tuổi đúng trước/sau sinh nhật', () => {
    expect(ageInYears('2000-06-15', new Date(2020, 5, 14))).toBe(19);
    expect(ageInYears('2000-06-15', new Date(2020, 5, 15))).toBe(20);
  });

  it('Trạng thái tài khoản sai -> 1025', () => {
    expect(errorOf({ status: 'abc' }, updateStatusSchema).code).toBe(1025);
    expect(updateStatusSchema.parse({ status: 'disabled' }).status).toBe('DISABLED');
  });
});
