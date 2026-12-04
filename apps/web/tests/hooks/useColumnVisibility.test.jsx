import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useColumnVisibility } from '../../src/hooks/useColumnVisibility.js';

const COLUMNS = [
  { key: 'title', label: 'Sách', alwaysVisible: true },
  { key: 'price', label: 'Giá' },
  { key: 'description', label: 'Mô tả', defaultVisible: false },
];
const KEY = 'test.columns';

describe('useColumnVisibility - ẩn/hiện cột', () => {
  it('Mặc định: cột defaultVisible=false bị ẩn', () => {
    const { result } = renderHook(() => useColumnVisibility(KEY, COLUMNS));
    expect(result.current.visibleColumns.map((c) => c.key)).toEqual(['title', 'price']);
  });

  it('Ẩn/hiện cột và ghi nhớ sau khi tải lại trang', () => {
    const first = renderHook(() => useColumnVisibility(KEY, COLUMNS));
    act(() => first.result.current.toggle('price'));
    act(() => first.result.current.toggle('description'));
    expect(first.result.current.visibleColumns.map((c) => c.key)).toEqual(['title', 'description']);

    const reloaded = renderHook(() => useColumnVisibility(KEY, COLUMNS));
    expect(reloaded.result.current.visibleColumns.map((c) => c.key)).toEqual(['title', 'description']);
  });

  it('Không thể ẩn cột bắt buộc; "Khôi phục mặc định" hoạt động', () => {
    const { result } = renderHook(() => useColumnVisibility(KEY, COLUMNS));
    act(() => result.current.toggle('title'));
    act(() => result.current.toggle('price'));
    expect(result.current.visible.title).toBe(true);
    act(() => result.current.reset());
    expect(result.current.visibleColumns.map((c) => c.key)).toEqual(['title', 'price']);
  });

  it('Dữ liệu lưu trong trình duyệt bị hỏng -> dùng mặc định, không lỗi', () => {
    window.localStorage.setItem(KEY, '{hỏng');
    const { result } = renderHook(() => useColumnVisibility(KEY, COLUMNS));
    expect(result.current.visibleColumns.map((c) => c.key)).toEqual(['title', 'price']);
  });
});
