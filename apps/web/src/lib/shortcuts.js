/**
 * Phím tắt CRUD của trang quản lý sách.
 * Tách thành hàm thuần (không phụ thuộc React) để dễ kiểm thử.
 */
export const SHORTCUTS = [
  { action: 'create', keys: 'N', description: 'Thêm sách mới' },
  { action: 'edit', keys: 'E', description: 'Sửa sách đang chọn' },
  { action: 'delete', keys: 'Delete / ⌫', description: 'Xóa sách đang chọn (chuyển vào thùng rác)' },
  { action: 'copy', keys: 'Ctrl/⌘ + D', description: 'Sao chép sách đang chọn' },
  { action: 'search', keys: 'Ctrl/⌘ + F', description: 'Tới ô tìm kiếm' },
  { action: 'prevPage', keys: '←', description: 'Trang trước' },
  { action: 'nextPage', keys: '→', description: 'Trang sau' },
  { action: 'up', keys: '↑', description: 'Chọn dòng phía trên' },
  { action: 'down', keys: '↓', description: 'Chọn dòng phía dưới' },
  { action: 'help', keys: '?', description: 'Hiện bảng phím tắt' },
  { action: 'escape', keys: 'Esc', description: 'Đóng hộp thoại / bỏ chọn' },
];

const isTypingTarget = (target) => {
  if (!target) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable === true;
};

/**
 * Chuyển 1 sự kiện bàn phím thành tên hành động (hoặc null).
 * Khi đang gõ trong ô nhập liệu: chỉ nhận Esc và Ctrl/⌘+F, để không chặn việc gõ chữ.
 */
export function matchShortcut(event) {
  const mod = event.ctrlKey || event.metaKey;
  const key = event.key;

  if (key === 'Escape') return 'escape';
  if (mod && (key === 'f' || key === 'F')) return 'search';
  if (isTypingTarget(event.target)) return null;
  if (mod && (key === 'd' || key === 'D')) return 'copy';
  if (mod || event.altKey) return null;

  switch (key) {
    case 'n':
    case 'N':
      return 'create';
    case 'e':
    case 'E':
      return 'edit';
    case 'Delete':
    case 'Backspace': // phím "delete" trên bàn phím Mac gửi mã Backspace
      return 'delete';
    case 'ArrowLeft':
      return 'prevPage';
    case 'ArrowRight':
      return 'nextPage';
    case 'ArrowUp':
      return 'up';
    case 'ArrowDown':
      return 'down';
    case '?':
      return 'help';
    default:
      return null;
  }
}
