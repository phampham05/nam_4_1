import { z } from 'zod';

/** Mã 6 số từ Google Authenticator (cho phép người dùng gõ có dấu cách: "123 456") */
const totpCode = z
  .string()
  .transform((v) => v.replace(/\s/g, ''))
  .pipe(z.string().regex(/^\d{6}$/, 'MFA_INVALID_CODE'));

const recoveryCode = z.string().trim().min(10).max(20);
const mfaToken = z.string().min(20).max(2048);

/** Cần đúng 1 trong 2: mã 6 số hoặc mã dự phòng */
const oneFactor = (shape) =>
  z
    .object({ ...shape, code: totpCode.optional(), recoveryCode: recoveryCode.optional() })
    .refine((v) => Boolean(v.code) !== Boolean(v.recoveryCode), { message: 'MFA_INVALID_CODE', path: ['code'] });

export const mfaLoginSchema = oneFactor({ mfaToken });
export const mfaSetupSchema = z.object({ mfaToken });
export const mfaActivateSchema = z.object({ mfaToken, code: totpCode });

export const mfaConfirmSchema = z.object({ code: totpCode });
export const mfaDisableSchema = oneFactor({ password: z.string().min(1).max(200) });
