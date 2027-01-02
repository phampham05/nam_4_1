/**
 * Lớp gọi API dùng chung cho toàn bộ frontend.
 * - Access token chỉ giữ trong BỘ NHỚ (biến JS), không lưu localStorage -> mã XSS khó lấy trộm.
 * - Refresh token nằm trong cookie httpOnly do server đặt, JS không đọc được.
 * - Gặp 401 -> tự gọi /auth/refresh 1 lần rồi gửi lại request.
 */
export const API_BASE = import.meta.env?.VITE_API_BASE ?? '/api';

export class ApiError extends Error {
  constructor(message, { status = 0, code = 0 } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

let accessToken = null;
let refreshPromise = null;
let onSessionExpired = null;

/**
 * Khu đăng nhập của tab hiện tại (Giai đoạn 7A): 'shop' (khách) hoặc 'admin' (quản trị).
 * Mỗi khu có cookie refresh riêng -> tab khách và tab quản trị đăng nhập cùng lúc được.
 */
let authArea = 'shop';
const AUTH_PATHS = {
  shop: { token: '/auth/token', refresh: '/auth/refresh', logout: '/auth/logout', mfa: '/auth/2fa' },
  admin: { token: '/auth/admin/token', refresh: '/auth/admin/refresh', logout: '/auth/admin/logout', mfa: '/auth/admin/2fa' },
};
export const getAuthArea = () => authArea;
export const authPaths = () => AUTH_PATHS[authArea];
/** Đổi khu: token của khu cũ bị bỏ (mỗi khu tự gia hạn bằng cookie của mình) */
export const setAuthArea = (area) => {
  const next = area === 'admin' ? 'admin' : 'shop';
  if (next !== authArea) {
    authArea = next;
    accessToken = null;
    refreshPromise = null;
  }
};

export const getAccessToken = () => accessToken;
export const setAccessToken = (token) => {
  accessToken = token || null;
};
/** Đăng ký hàm được gọi khi phiên đăng nhập hết hạn hẳn (refresh thất bại) */
export const setSessionExpiredHandler = (handler) => {
  onSessionExpired = handler;
};

async function readJson(response) {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

/**
 * Lấy access token mới bằng cookie refresh.
 * "Single-flight": nhiều request cùng bị 401 chỉ gọi refresh ĐÚNG 1 LẦN.
 * Điều này quan trọng vì refresh token bị xoay vòng - gọi 2 lần với cùng 1 token
 * sẽ bị server coi là token bị đánh cắp và thu hồi toàn bộ phiên.
 */
export function refreshAccessToken() {
  if (!refreshPromise) {
    const area = authArea;
    const promise = fetch(`${API_BASE}${AUTH_PATHS[area].refresh}`, { method: 'POST', credentials: 'include' })
      .then(async (response) => {
        const data = await readJson(response);
        if (!response.ok || data?.code !== 1000 || !data?.result?.token) {
          throw new ApiError(data?.message ?? 'Unauthenticated', { status: response.status, code: data?.code ?? 1006 });
        }
        // Tab đã chuyển sang khu khác trong lúc chờ -> bỏ token của khu cũ
        if (area !== authArea) throw new ApiError('Unauthenticated', { status: 401, code: 1006 });
        accessToken = data.result.token;
        return accessToken;
      })
      .finally(() => {
        if (refreshPromise === promise) refreshPromise = null;
      });
    refreshPromise = promise;
  }
  return refreshPromise;
}

export function buildUrl(path, query) {
  const params = new URLSearchParams();
  Object.entries(query ?? {}).forEach(([key, value]) => {
    if (value === undefined || value === null || value === '') return;
    params.set(key, Array.isArray(value) ? value.join(',') : String(value));
  });
  const search = params.toString();
  return `${API_BASE}${path}${search ? `?${search}` : ''}`;
}

/** Lấy tên file từ header Content-Disposition: attachment; filename="books-2026.xlsx" */
export function parseFileName(contentDisposition, fallback = 'download') {
  const match = /filename="?([^";]+)"?/i.exec(contentDisposition ?? '');
  return match ? match[1] : fallback;
}

async function send(path, options = {}, canRetry = true) {
  const { method = 'GET', body, query, responseType = 'json' } = options;
  const headers = {};
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

  const init = { method, headers, credentials: 'include' };
  if (body instanceof FormData) {
    init.body = body; // trình duyệt tự đặt Content-Type multipart
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }

  const response = await fetch(buildUrl(path, query), init);

  // Hết hạn access token -> refresh rồi thử lại 1 lần (trừ các API /auth/*)
  if (response.status === 401 && canRetry && !path.startsWith('/auth/')) {
    try {
      await refreshAccessToken();
    } catch {
      accessToken = null;
      onSessionExpired?.();
      throw new ApiError('Phiên đăng nhập đã hết hạn', { status: 401, code: 1006 });
    }
    return send(path, options, false);
  }

  if (responseType === 'blob' && response.ok) {
    return {
      blob: await response.blob(),
      fileName: parseFileName(response.headers.get('Content-Disposition')),
    };
  }

  const data = await readJson(response);
  if (!response.ok || (data && data.code !== 1000)) {
    throw new ApiError(data?.message ?? `HTTP ${response.status}`, { status: response.status, code: data?.code ?? 0 });
  }
  return data?.result;
}

export const api = {
  get: (path, options) => send(path, { ...options, method: 'GET' }),
  post: (path, body, options) => send(path, { ...options, method: 'POST', body }),
  put: (path, body, options) => send(path, { ...options, method: 'PUT', body }),
  patch: (path, body, options) => send(path, { ...options, method: 'PATCH', body }),
  delete: (path, options) => send(path, { ...options, method: 'DELETE' }),
  download: (path, query) => send(path, { method: 'GET', query, responseType: 'blob' }),
};

/** Lưu file (Blob) về máy người dùng */
export function saveBlob(blob, fileName) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
