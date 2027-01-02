import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, authPaths, refreshAccessToken, setAccessToken, setAuthArea, setSessionExpiredHandler } from '../lib/api.js';

const AuthContext = createContext(null);

/** Gom tên role + tên permission của người dùng vào 1 Set để kiểm tra nhanh */
export function collectPermissions(user) {
  const result = new Set();
  (user?.roles ?? []).forEach((role) => {
    result.add(`ROLE_${role.name}`);
    (role.permissions ?? []).forEach((permission) => result.add(permission.name));
  });
  return result;
}

const isStaffAccount = (me) => (me?.roles ?? []).some((role) => role.name === 'ADMIN' || role.name === 'STAFF');

/**
 * Trạng thái đăng nhập của 1 KHU (Giai đoạn 7A):
 * - area="shop"  : giao diện khách hàng (/, /books, /cart, /orders...) - chỉ tài khoản khách
 * - area="admin" : khu quản trị (/admin/...) - chỉ nhân viên (ADMIN / STAFF)
 * Mỗi khu dùng cookie refresh riêng, nên tab khách và tab quản trị đăng nhập 2 tài khoản cùng lúc được.
 */
export function AuthProvider({ area = 'shop', children }) {
  // Đặt khu NGAY khi render (trước effect của component con) để mọi request đi đúng nhóm API đăng nhập
  setAuthArea(area);
  const [user, setUser] = useState(null);
  const [status, setStatus] = useState('loading'); // loading | authenticated | anonymous

  const loadCurrentUser = useCallback(async () => {
    const me = await api.get('/users/my-info');
    // Phiên cũ (trước khi tách khu) của nhân viên còn sót ở khu khách -> đăng xuất khỏi khu khách
    if (area === 'shop' && isStaffAccount(me)) {
      await api.post(authPaths().logout).catch(() => {});
      setAccessToken(null);
      setUser(null);
      setStatus('anonymous');
      return null;
    }
    setUser(me);
    setStatus('authenticated');
    return me;
  }, [area]);

  // Mở lại trang: thử khôi phục phiên đăng nhập bằng cookie refresh (httpOnly)
  useEffect(() => {
    let cancelled = false;
    setSessionExpiredHandler(() => {
      setUser(null);
      setStatus('anonymous');
    });

    refreshAccessToken()
      .then(() => (cancelled ? null : loadCurrentUser()))
      .catch(() => {
        if (!cancelled) {
          setUser(null);
          setStatus('anonymous');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [loadCurrentUser]);

  /**
   * Bước 1: email + mật khẩu.
   * - Không cần 2FA -> đăng nhập xong, trả thông tin tài khoản
   * - Cần 2FA (Giai đoạn 6B) -> trả { mfa: { mfaRequired | mfaSetupRequired, mfaToken } }, CHƯA đăng nhập
   */
  const login = useCallback(
    async (email, password) => {
      // Khu khách gửi area=shop -> server từ chối tài khoản nhân viên (1036); khu quản trị dùng /auth/admin/token
      const result = await api.post(authPaths().token, area === 'admin' ? { email, password } : { email, password, area: 'shop' });
      if (!result.authenticated) return { mfa: result };
      setAccessToken(result.token);
      return loadCurrentUser();
    },
    [loadCurrentUser, area],
  );

  /** Bước 2: mã 6 số ({ code }) hoặc mã dự phòng ({ recoveryCode }) -> đăng nhập xong */
  const verifyMfa = useCallback(
    async (mfaToken, factor) => {
      const result = await api.post(`${authPaths().mfa}/verify`, { mfaToken, ...factor });
      setAccessToken(result.token);
      await loadCurrentUser();
      return result;
    },
    [loadCurrentUser],
  );

  /** ADMIN lần đầu: lấy mã QR để cài Google Authenticator */
  const startRequiredMfaSetup = useCallback((mfaToken) => api.post(`${authPaths().mfa}/setup`, { mfaToken }), []);

  /**
   * ADMIN nhập mã đầu tiên -> server bật 2FA và cấp token. CHƯA chuyển trang ngay:
   * trả { token, recoveryCodes } để hiện mã dự phòng, người dùng bấm "đã lưu" mới gọi acceptToken(token).
   */
  const activateRequiredMfa = useCallback((mfaToken, code) => api.post(`${authPaths().mfa}/activate`, { mfaToken, code }), []);

  const acceptToken = useCallback(
    async (token) => {
      setAccessToken(token);
      return loadCurrentUser();
    },
    [loadCurrentUser],
  );

  const logout = useCallback(async () => {
    try {
      await api.post(authPaths().logout);
    } finally {
      setAccessToken(null);
      setUser(null);
      setStatus('anonymous');
    }
  }, []);

  const value = useMemo(() => {
    const permissions = collectPermissions(user);
    return {
      user,
      status,
      login,
      verifyMfa,
      startRequiredMfaSetup,
      activateRequiredMfa,
      acceptToken,
      logout,
      /** Tải lại thông tin tài khoản (sau khi sửa hồ sơ) */
      reloadUser: loadCurrentUser,
      /** ADMIN luôn được phép; vai trò khác cần có đúng permission (giống backend) */
      hasPermission: (permission) => permissions.has('ROLE_ADMIN') || permissions.has(permission),
    };
  }, [user, status, login, verifyMfa, startRequiredMfaSetup, activateRequiredMfa, acceptToken, logout, loadCurrentUser]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth phải được dùng bên trong <AuthProvider>');
  return context;
}
