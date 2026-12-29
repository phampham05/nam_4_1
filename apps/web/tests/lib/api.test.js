import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError, buildUrl, parseFileName, setAccessToken, setAuthArea, setSessionExpiredHandler } from '../../src/lib/api.js';

const json = (status, body) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('lib/api - gọi API và tự làm mới token', () => {
  let fetchMock;

  beforeEach(() => {
    setAccessToken('old-token');
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    setAccessToken(null);
    setSessionExpiredHandler(null);
  });

  it('Gửi kèm access token trong header Authorization', async () => {
    fetchMock.mockResolvedValue(json(200, { code: 1000, result: 'ok' }));
    await api.get('/books');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/books');
    expect(init.headers.Authorization).toBe('Bearer old-token');
    expect(init.credentials).toBe('include');
  });

  it('Access token hết hạn (401) -> gọi /auth/refresh rồi gửi lại request', async () => {
    fetchMock
      .mockResolvedValueOnce(json(401, { code: 1006, message: 'Unauthenticated' }))
      .mockResolvedValueOnce(json(200, { code: 1000, result: { token: 'new-token', authenticated: true } }))
      .mockResolvedValueOnce(json(200, { code: 1000, result: 'ok' }));

    await expect(api.get('/books/trash')).resolves.toBe('ok');
    expect(fetchMock.mock.calls[1][0]).toBe('/api/auth/refresh');
    expect(fetchMock.mock.calls[2][1].headers.Authorization).toBe('Bearer new-token');
  });

  it('Khu quản trị (area=admin) -> làm mới bằng /auth/admin/refresh (phiên riêng, cookie np_admin_refresh)', async () => {
    setAuthArea('admin');
    setAccessToken('admin-old');
    fetchMock
      .mockResolvedValueOnce(json(401, { code: 1006, message: 'Unauthenticated' }))
      .mockResolvedValueOnce(json(200, { code: 1000, result: { token: 'admin-new', authenticated: true } }))
      .mockResolvedValueOnce(json(200, { code: 1000, result: 'ok' }));
    try {
      await expect(api.get('/orders/admin')).resolves.toBe('ok');
      expect(fetchMock.mock.calls[1][0]).toBe('/api/auth/admin/refresh');
      expect(fetchMock.mock.calls[2][1].headers.Authorization).toBe('Bearer admin-new');
    } finally {
      setAuthArea('shop');
    }
  });

  it('Nhiều request cùng bị 401 -> chỉ refresh ĐÚNG 1 lần (tránh bị coi là dùng lại refresh token)', async () => {
    let refreshCount = 0;
    fetchMock.mockImplementation(async (url, init) => {
      if (url === '/api/auth/refresh') {
        refreshCount += 1;
        await new Promise((r) => setTimeout(r, 20));
        return json(200, { code: 1000, result: { token: 'fresh' } });
      }
      return init.headers.Authorization === 'Bearer fresh'
        ? json(200, { code: 1000, result: url })
        : json(401, { code: 1006 });
    });

    const results = await Promise.all([api.get('/a'), api.get('/b'), api.get('/c')]);
    expect(results).toEqual(['/api/a', '/api/b', '/api/c']);
    expect(refreshCount).toBe(1);
  });

  it('Refresh thất bại -> báo hết phiên (1006) và gọi handler đăng xuất', async () => {
    const onExpired = vi.fn();
    setSessionExpiredHandler(onExpired);
    fetchMock.mockResolvedValueOnce(json(401, { code: 1006 })).mockResolvedValueOnce(json(401, { code: 1006 }));

    const error = await api.get('/books/trash').catch((e) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error.code).toBe(1006);
    expect(onExpired).toHaveBeenCalledOnce();
  });

  it('Lỗi nghiệp vụ -> ApiError có code của server', async () => {
    fetchMock.mockResolvedValue(json(404, { code: 1012, message: 'Book not found' }));
    const error = await api.get('/books/x').catch((e) => e);
    expect(error.code).toBe(1012);
    expect(error.status).toBe(404);
  });

  it('buildUrl bỏ tham số rỗng, nối mảng bằng dấu phẩy; đọc tên file tải về', () => {
    expect(buildUrl('/books', { q: '', page: 0, ids: ['a', 'b'], category: undefined })).toBe('/api/books?page=0&ids=a%2Cb');
    expect(parseFileName('attachment; filename="books-202612041200.xlsx"')).toBe('books-202612041200.xlsx');
    expect(parseFileName(null, 'x.bin')).toBe('x.bin');
  });
});
