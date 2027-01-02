import { jsonBody, secured, stdResponses } from '../../docs/helpers.js';

const tags = ['2FA (TOTP)'];
const loginErrors = {
  400: 'Sai mã (1801)',
  401: 'Vé mfaToken sai / hết hạn 5 phút (1802)',
  429: 'Sai mã 5 lần liên tiếp -> khóa 15 phút (1803)',
};
const mfaToken = { type: 'string', description: 'Vé trả về ở bước đăng nhập 1 (khi mfaRequired / mfaSetupRequired = true)' };
const code = { type: 'string', example: '123456', description: 'Mã 6 số trong Google Authenticator' };
const recoveryCode = { type: 'string', example: 'ABCDE-FGH23', description: 'Mã dự phòng (dùng thay cho code)' };

/** Đăng ký 3 API bước 2 cho 1 khu đăng nhập */
function loginStep(prefix, label) {
  return {
    [`${prefix}/2fa/verify`]: {
      post: {
        tags,
        summary: `${label}: bước 2 đăng nhập - nhập mã 6 số HOẶC mã dự phòng -> nhận token`,
        requestBody: jsonBody({ mfaToken, code, recoveryCode }, ['mfaToken']),
        responses: stdResponses(loginErrors),
      },
    },
    [`${prefix}/2fa/setup`]: {
      post: {
        tags,
        summary: `${label}: ADMIN chưa cài 2FA -> tạo mã QR để quét bằng Google Authenticator`,
        requestBody: jsonBody({ mfaToken }, ['mfaToken']),
        responses: stdResponses({ 401: 'Vé sai / hết hạn (1802)' }),
      },
    },
    [`${prefix}/2fa/activate`]: {
      post: {
        tags,
        summary: `${label}: ADMIN nhập mã 6 số đầu tiên -> bật 2FA, nhận token + 10 mã dự phòng`,
        requestBody: jsonBody({ mfaToken, code }, ['mfaToken', 'code']),
        responses: stdResponses(loginErrors),
      },
    },
  };
}

export const mfaDocs = {
  ...loginStep('/auth', 'Khu khách'),
  ...loginStep('/auth/admin', 'Khu quản trị'),
  '/users/my-2fa': {
    get: { tags, summary: 'Trạng thái 2FA của tài khoản đang đăng nhập', security: secured, responses: stdResponses() },
  },
  '/users/my-2fa/setup': {
    post: { tags, summary: 'Bắt đầu bật 2FA: tạo khóa bí mật + mã QR', security: secured, responses: stdResponses({ 400: 'Đã bật rồi (1804)' }) },
  },
  '/users/my-2fa/enable': {
    post: {
      tags,
      summary: 'Xác nhận bật 2FA bằng mã 6 số -> trả 10 mã dự phòng (chỉ hiện 1 lần)',
      security: secured,
      requestBody: jsonBody({ code }, ['code']),
      responses: stdResponses({ 400: 'Sai mã (1801) / chưa gọi setup (1806)', 429: 'Khóa 15 phút (1803)' }),
    },
  },
  '/users/my-2fa/disable': {
    post: {
      tags,
      summary: 'Tắt 2FA (STAFF, khách) - cần mật khẩu + mã 6 số hoặc mã dự phòng. ADMIN không tắt được.',
      security: secured,
      requestBody: jsonBody({ password: { type: 'string' }, code, recoveryCode }, ['password']),
      responses: stdResponses({ 400: 'Sai mật khẩu (1023) / sai mã (1801)', 403: 'ADMIN bắt buộc 2FA (1807)' }),
    },
  },
  '/users/my-2fa/recovery-codes': {
    post: {
      tags,
      summary: 'Tạo lại 10 mã dự phòng (mã cũ hết hiệu lực)',
      security: secured,
      requestBody: jsonBody({ code }, ['code']),
      responses: stdResponses({ 400: 'Sai mã (1801)' }),
    },
  },
};
