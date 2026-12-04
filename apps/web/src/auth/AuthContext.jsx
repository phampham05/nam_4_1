import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, refreshAccessToken, setAccessToken, setSessionExpiredHandler } from '../lib/api.js';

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

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [status, setStatus] = useState('loading'); // loading | authenticated | anonymous

  const loadCurrentUser = useCallback(async () => {
    const me = await api.get('/users/my-info');
    setUser(me);
    setStatus('authenticated');
    return me;
  }, []);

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

  const login = useCallback(
    async (email, password) => {
      const result = await api.post('/auth/token', { email, password });
      setAccessToken(result.token);
      return loadCurrentUser();
    },
    [loadCurrentUser],
  );

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout');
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
      logout,
      /** ADMIN luôn được phép; vai trò khác cần có đúng permission (giống backend) */
      hasPermission: (permission) => permissions.has('ROLE_ADMIN') || permissions.has(permission),
    };
  }, [user, status, login, logout]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth phải được dùng bên trong <AuthProvider>');
  return context;
}
