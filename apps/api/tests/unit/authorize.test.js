import { describe, expect, it, vi } from 'vitest';
import { AppError } from '../../src/common/errors/app-error.js';
import { Permission } from '../../src/common/permissions.js';
import { authorize } from '../../src/middlewares/auth.js';

const reqWith = (auth) =>
  ({ auth: auth && { userId: 'u1', email: 'x@test.local', jti: 'j', exp: 0, roles: [], permissions: [], ...auth } });

function run(required, auth) {
  const next = vi.fn();
  try {
    authorize(...required)(reqWith(auth), {}, next);
    return 'ALLOWED';
  } catch (err) {
    return err instanceof AppError ? err.errorKey : err;
  }
}

describe('authorize - phân quyền RBAC (unit)', () => {
  it('ADMIN luôn được phép', () => {
    expect(run([Permission.USER_MANAGE], { roles: ['ADMIN'] })).toBe('ALLOWED');
  });

  it('STAFF có BOOK_MANAGE -> được quản lý sách', () => {
    expect(run([Permission.BOOK_MANAGE], { roles: ['STAFF'], permissions: ['BOOK_MANAGE'] })).toBe('ALLOWED');
  });

  it('STAFF KHÔNG có USER_MANAGE -> bị chặn (1007)', () => {
    expect(run([Permission.USER_MANAGE], { roles: ['STAFF'], permissions: ['BOOK_MANAGE'] })).toBe(
      'UNAUTHORIZED',
    );
  });

  it('USER thường -> bị chặn', () => {
    expect(run([Permission.BOOK_MANAGE], { roles: ['USER'] })).toBe('UNAUTHORIZED');
  });

  it('Chưa đăng nhập -> 1006', () => {
    expect(run([Permission.BOOK_MANAGE])).toBe('UNAUTHENTICATED');
  });
});
