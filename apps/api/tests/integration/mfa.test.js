import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { closeDatabase, pool } from '../../src/config/database.js';
import { currentStep, hotp, totp } from '../../src/modules/mfa/totp.js';
import { cleanupTestUsers, getRefreshCookie, grantRole, uniqueEmail } from '../helpers/test-utils.js';

/**
 * Giai đoạn 6B - Xác thực 2 lớp TOTP (Google Authenticator)
 * Mã 6 số trong test được tính từ khóa bí mật server trả về lúc cài (giống ứng dụng trên điện thoại).
 */
describe('2FA TOTP (integration)', () => {
  const app = createApp();
  const password = 'Secret123';
  const bearer = (token) => ({ Authorization: `Bearer ${token}` });
  /** Mã của bước kế tiếp: server chấp nhận lệch +1 bước, dùng để đăng nhập ngay sau khi vừa dùng mã hiện tại */
  const nextCode = (secret) => hotp(secret, currentStep() + 1);

  afterAll(async () => {
    await cleanupTestUsers();
    await closeDatabase();
  });

  async function registerCustomer(prefix) {
    const email = uniqueEmail(prefix);
    await request(app).post('/auth/register').send({ email, password }).expect(200);
    const token = (await request(app).post('/auth/token').send({ email, password, area: 'shop' }).expect(200)).body.result.token;
    return { email, token };
  }

  /** Khách tự bật 2FA trong trang tài khoản -> trả khóa bí mật + 10 mã dự phòng */
  async function enableMfa(token) {
    const setup = await request(app).post('/users/my-2fa/setup').set(bearer(token)).expect(200);
    const { secret } = setup.body.result;
    const enabled = await request(app).post('/users/my-2fa/enable').set(bearer(token)).send({ code: totp(secret) }).expect(200);
    return { secret, recoveryCodes: enabled.body.result.recoveryCodes };
  }

  it('Khách bật 2FA: tạo QR, sai mã bị từ chối, đúng mã -> bật + 10 mã dự phòng', async () => {
    const { email, token } = await registerCustomer('mfa_on');

    const before = await request(app).get('/users/my-2fa').set(bearer(token)).expect(200);
    expect(before.body.result).toMatchObject({ enabled: false, required: false });

    // Chưa gọi setup mà đã gửi mã -> 1806
    expect((await request(app).post('/users/my-2fa/enable').set(bearer(token)).send({ code: '123456' }).expect(400)).body.code).toBe(1806);

    const setup = await request(app).post('/users/my-2fa/setup').set(bearer(token)).expect(200);
    const { secret, otpauthUrl, qrDataUrl } = setup.body.result;
    expect(secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(otpauthUrl.startsWith('otpauth://totp/')).toBe(true);
    expect(qrDataUrl.startsWith('data:image/png;base64,')).toBe(true);

    // Khóa bí mật KHÔNG lưu bản rõ trong DB
    const [rows] = await pool.query(
      'SELECT m.pending_secret_enc FROM user_mfa m JOIN `user` u ON u.id = m.user_id WHERE u.email = ?',
      [email],
    );
    expect(rows[0].pending_secret_enc.includes(secret)).toBe(false);

    const wrong = await request(app).post('/users/my-2fa/enable').set(bearer(token)).send({ code: '000000' === totp(secret) ? '111111' : '000000' }).expect(400);
    expect(wrong.body.code).toBe(1801);

    const enabled = await request(app).post('/users/my-2fa/enable').set(bearer(token)).send({ code: totp(secret) }).expect(200);
    expect(enabled.body.result.recoveryCodes).toHaveLength(10);

    const after = await request(app).get('/users/my-2fa').set(bearer(token)).expect(200);
    expect(after.body.result).toMatchObject({ enabled: true, recoveryCodesLeft: 10 });
    expect((await request(app).get('/users/my-info').set(bearer(token))).body.result.twoFactorEnabled).toBe(true);

    // Bật rồi thì không setup lại được
    expect((await request(app).post('/users/my-2fa/setup').set(bearer(token)).expect(400)).body.code).toBe(1804);
  });

  it('Đăng nhập khi đã bật 2FA: bước 1 chưa cấp token/cookie, bước 2 đúng mã mới cấp; mã đã dùng không dùng lại được', async () => {
    const { email, token } = await registerCustomer('mfa_login');
    const { secret } = await enableMfa(token);

    const step1 = await request(app).post('/auth/token').send({ email, password, area: 'shop' }).expect(200);
    expect(step1.body.result).toMatchObject({ authenticated: false, mfaRequired: true });
    expect(step1.body.result.token).toBeUndefined();
    expect(step1.headers['set-cookie']).toBeUndefined();
    const { mfaToken } = step1.body.result;

    // Vé 2FA không phải access token
    expect((await request(app).get('/users/my-info').set(bearer(mfaToken)).expect(401)).body.code).toBe(1006);

    // Mã vừa dùng để bật 2FA (đúng bước 30 giây đã ghi trong DB) -> bị chặn dùng lại
    const [[row]] = await pool.query(
      'SELECT m.last_used_step FROM user_mfa m JOIN `user` u ON u.id = m.user_id WHERE u.email = ?',
      [email],
    );
    const replay = await request(app).post('/auth/2fa/verify').send({ mfaToken, code: hotp(secret, Number(row.last_used_step)) }).expect(400);
    expect(replay.body.code).toBe(1801);

    const code = nextCode(secret);
    const step2 = await request(app).post('/auth/2fa/verify').send({ mfaToken, code }).expect(200);
    expect(step2.body.result.authenticated).toBe(true);
    expect(step2.body.result.token).toBeTruthy();
    expect(getRefreshCookie(step2)).toBeTruthy();

    // Dùng lại đúng mã vừa đăng nhập -> bị chặn
    const again = await request(app).post('/auth/2fa/verify').send({ mfaToken, code }).expect(400);
    expect(again.body.code).toBe(1801);
  });

  it('Mã dự phòng: đăng nhập được 1 lần, dùng lại bị từ chối, số mã còn lại giảm', async () => {
    const { email, token } = await registerCustomer('mfa_recovery');
    const { recoveryCodes } = await enableMfa(token);

    const loginTicket = async () =>
      (await request(app).post('/auth/token').send({ email, password, area: 'shop' }).expect(200)).body.result.mfaToken;

    const ok = await request(app)
      .post('/auth/2fa/verify')
      .send({ mfaToken: await loginTicket(), recoveryCode: recoveryCodes[0].toLowerCase() })
      .expect(200);
    expect(ok.body.result).toMatchObject({ authenticated: true, recoveryCodesLeft: 9 });

    const reused = await request(app).post('/auth/2fa/verify').send({ mfaToken: await loginTicket(), recoveryCode: recoveryCodes[0] }).expect(400);
    expect(reused.body.code).toBe(1801);

    // Gửi cả 2 loại mã cùng lúc -> dữ liệu không hợp lệ
    const both = await request(app)
      .post('/auth/2fa/verify')
      .send({ mfaToken: await loginTicket(), code: '123456', recoveryCode: recoveryCodes[1] })
      .expect(400);
    expect(both.body.code).toBe(1801);
  });

  it('Chống dò mã: sai 5 lần liên tiếp -> khóa 15 phút, mã đúng cũng bị từ chối (1803)', async () => {
    const { email, token } = await registerCustomer('mfa_brute');
    const { secret } = await enableMfa(token);
    const { mfaToken } = (await request(app).post('/auth/token').send({ email, password, area: 'shop' }).expect(200)).body.result;

    const good = new Set([-1, 0, 1].map((d) => hotp(secret, currentStep() + d)));
    const wrongCodes = ['000000', '111111', '222222', '333333', '444444', '555555', '666666'].filter((c) => !good.has(c)).slice(0, 5);
    for (const code of wrongCodes) {
      expect((await request(app).post('/auth/2fa/verify').send({ mfaToken, code }).expect(400)).body.code).toBe(1801);
    }
    const locked = await request(app).post('/auth/2fa/verify').send({ mfaToken, code: nextCode(secret) }).expect(429);
    expect(locked.body.code).toBe(1803);
  });

  it('Vé 2FA của khu khách không dùng được ở khu quản trị và ngược lại (1802); vé giả / hết hạn bị từ chối', async () => {
    const { email, token } = await registerCustomer('mfa_area');
    const { secret } = await enableMfa(token);
    const { mfaToken } = (await request(app).post('/auth/token').send({ email, password, area: 'shop' }).expect(200)).body.result;

    expect((await request(app).post('/auth/admin/2fa/verify').send({ mfaToken, code: nextCode(secret) }).expect(401)).body.code).toBe(1802);
    expect((await request(app).post('/auth/2fa/verify').send({ mfaToken: `${mfaToken.slice(0, -4)}AAAA`, code: nextCode(secret) }).expect(401)).body.code).toBe(1802);
    // Vé đăng nhập ('login') không dùng cho API cài đặt bắt buộc ('setup')
    expect((await request(app).post('/auth/2fa/setup').send({ mfaToken }).expect(401)).body.code).toBe(1802);
  });

  it('Khách tắt 2FA: cần đúng mật khẩu + mã; tắt xong đăng nhập lại chỉ cần mật khẩu', async () => {
    const { email, token } = await registerCustomer('mfa_off');
    const { secret } = await enableMfa(token);

    const badPassword = await request(app).post('/users/my-2fa/disable').set(bearer(token)).send({ password: 'Sai12345', code: nextCode(secret) }).expect(400);
    expect(badPassword.body.code).toBe(1023);

    await request(app).post('/users/my-2fa/disable').set(bearer(token)).send({ password, code: nextCode(secret) }).expect(200);
    const login = await request(app).post('/auth/token').send({ email, password, area: 'shop' }).expect(200);
    expect(login.body.result.authenticated).toBe(true);
    expect((await request(app).get('/users/my-info').set(bearer(login.body.result.token))).body.result.twoFactorEnabled).toBe(false);
  });

  it('Trường twoFactorEnabled cũ (bản Java) không còn tự bật/tắt 2FA qua PUT /users/me', async () => {
    const { token } = await registerCustomer('mfa_flag');
    await request(app).put('/users/me').set(bearer(token)).send({ twoFactorEnabled: true }).expect(200);
    expect((await request(app).get('/users/my-2fa').set(bearer(token))).body.result.enabled).toBe(false);
    expect((await request(app).get('/users/my-info').set(bearer(token))).body.result.twoFactorEnabled).toBe(false);
  });

  it('ADMIN bắt buộc 2FA: đăng nhập quản trị lần đầu phải cài QR, nhập đúng mã mới có token; không tự tắt được', async () => {
    const email = uniqueEmail('mfa_admin');
    await request(app).post('/auth/register').send({ email, password }).expect(200);
    await grantRole(email, 'ADMIN');

    const step1 = await request(app).post('/auth/admin/token').send({ email, password }).expect(200);
    expect(step1.body.result).toMatchObject({ authenticated: false, mfaSetupRequired: true });
    expect(step1.headers['set-cookie']).toBeUndefined();
    const { mfaToken } = step1.body.result;

    // Đường Swagger (/auth/token không có area) cũng không né được 2FA
    expect((await request(app).post('/auth/token').send({ email, password }).expect(200)).body.result.mfaSetupRequired).toBe(true);

    const setup = await request(app).post('/auth/admin/2fa/setup').send({ mfaToken }).expect(200);
    const { secret } = setup.body.result;
    expect(setup.body.result.qrDataUrl.startsWith('data:image/png;base64,')).toBe(true);

    expect((await request(app).post('/auth/admin/2fa/activate').send({ mfaToken, code: '12345' }).expect(400)).body.code).toBe(1801);

    const activated = await request(app).post('/auth/admin/2fa/activate').send({ mfaToken, code: totp(secret) }).expect(200);
    expect(activated.body.result.authenticated).toBe(true);
    expect(activated.body.result.recoveryCodes).toHaveLength(10);
    expect(getRefreshCookie(activated, 'np_admin_refresh')).toBeTruthy();
    const adminToken = activated.body.result.token;

    const status = await request(app).get('/users/my-2fa').set(bearer(adminToken)).expect(200);
    expect(status.body.result).toMatchObject({ enabled: true, required: true });

    const disable = await request(app).post('/users/my-2fa/disable').set(bearer(adminToken)).send({ password, code: nextCode(secret) }).expect(403);
    expect(disable.body.code).toBe(1807);

    // Lần đăng nhập sau: đã cài -> mfaRequired (nhập mã), không phải cài lại
    const next = await request(app).post('/auth/admin/token').send({ email, password }).expect(200);
    expect(next.body.result).toMatchObject({ mfaRequired: true, mfaSetupRequired: false });
  });

  it('Phiên cũ của tài khoản vừa được nâng lên ADMIN mà chưa cài 2FA -> refresh bị từ chối (1808)', async () => {
    const email = uniqueEmail('mfa_promoted');
    await request(app).post('/auth/register').send({ email, password }).expect(200);
    const login = await request(app).post('/auth/token').send({ email, password }).expect(200);
    const cookie = getRefreshCookie(login);
    await grantRole(email, 'ADMIN');

    const res = await request(app).post('/auth/refresh').set('Cookie', cookie).expect(403);
    expect(res.body.code).toBe(1808);
  });
});
