import { describe, expect, it } from 'vitest';
import { matchShortcut } from '../../src/lib/shortcuts.js';

const key = (k, extra = {}) => ({ key: k, target: document.body, ...extra });
const inInput = (k, extra = {}) => ({ key: k, target: document.createElement('input'), ...extra });

describe('Phím tắt CRUD', () => {
  it('Nhận đúng các phím tắt cơ bản', () => {
    expect(matchShortcut(key('n'))).toBe('create');
    expect(matchShortcut(key('E'))).toBe('edit');
    expect(matchShortcut(key('Delete'))).toBe('delete');
    expect(matchShortcut(key('Backspace'))).toBe('delete'); // phím delete của Mac
    expect(matchShortcut(key('ArrowLeft'))).toBe('prevPage');
    expect(matchShortcut(key('ArrowRight'))).toBe('nextPage');
    expect(matchShortcut(key('?'))).toBe('help');
    expect(matchShortcut(key('Escape'))).toBe('escape');
  });

  it('Ctrl (Windows) và ⌘ (Mac) đều dùng được', () => {
    expect(matchShortcut(key('d', { ctrlKey: true }))).toBe('copy');
    expect(matchShortcut(key('d', { metaKey: true }))).toBe('copy');
    expect(matchShortcut(key('f', { metaKey: true }))).toBe('search');
  });

  it('Đang gõ trong ô nhập liệu -> không kích hoạt N/E/Delete, nhưng vẫn nhận Esc và Ctrl+F', () => {
    expect(matchShortcut(inInput('n'))).toBeNull();
    expect(matchShortcut(inInput('Backspace'))).toBeNull();
    expect(matchShortcut(inInput('d', { ctrlKey: true }))).toBeNull();
    expect(matchShortcut(inInput('Escape'))).toBe('escape');
    expect(matchShortcut(inInput('f', { ctrlKey: true }))).toBe('search');
  });

  it('Tổ hợp phím khác (Ctrl+N, Alt+E) -> bỏ qua, để trình duyệt xử lý', () => {
    expect(matchShortcut(key('n', { ctrlKey: true }))).toBeNull();
    expect(matchShortcut(key('e', { altKey: true }))).toBeNull();
    expect(matchShortcut(key('x'))).toBeNull();
  });
});
