import { useCallback, useState } from 'react';

/** Đọc cấu hình cột đã lưu; dữ liệu hỏng hoặc trình duyệt chặn localStorage -> dùng mặc định */
export function loadVisibility(storageKey, columns) {
  const defaults = Object.fromEntries(columns.map((c) => [c.key, c.defaultVisible !== false]));
  try {
    const saved = JSON.parse(window.localStorage.getItem(storageKey) ?? 'null');
    if (!saved || typeof saved !== 'object') return defaults;
    return Object.fromEntries(
      columns.map((c) => [c.key, c.alwaysVisible ? true : typeof saved[c.key] === 'boolean' ? saved[c.key] : defaults[c.key]]),
    );
  } catch {
    return defaults;
  }
}

/** Ẩn/hiện cột của bảng, ghi nhớ lựa chọn trong localStorage của trình duyệt */
export function useColumnVisibility(storageKey, columns) {
  const [visible, setVisible] = useState(() => loadVisibility(storageKey, columns));

  const save = useCallback(
    (next) => {
      setVisible(next);
      try {
        window.localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        // Không lưu được (chế độ ẩn danh...) -> vẫn dùng được trong phiên hiện tại
      }
    },
    [storageKey],
  );

  const toggle = useCallback(
    (key) => {
      const column = columns.find((c) => c.key === key);
      if (!column || column.alwaysVisible) return;
      save({ ...visible, [key]: !visible[key] });
    },
    [columns, save, visible],
  );

  const reset = useCallback(() => {
    save(Object.fromEntries(columns.map((c) => [c.key, c.defaultVisible !== false])));
  }, [columns, save]);

  const visibleColumns = columns.filter((c) => visible[c.key]);

  return { visible, visibleColumns, toggle, reset };
}
