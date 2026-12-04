import { useEffect, useRef } from 'react';
import { matchShortcut } from '../lib/shortcuts.js';

/**
 * Lắng nghe phím tắt trên toàn trang.
 * handlers: { create: fn, edit: fn, ... } - tên hành động xem trong lib/shortcuts.js
 * Handler trả về false -> KHÔNG chặn hành vi mặc định của trình duyệt.
 */
export function useKeyboardShortcuts(handlers, enabled = true) {
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  useEffect(() => {
    if (!enabled) return undefined;

    const onKeyDown = (event) => {
      const action = matchShortcut(event);
      const handler = action ? handlersRef.current[action] : null;
      if (!handler) return;
      const result = handler(event);
      if (result !== false) event.preventDefault();
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [enabled]);
}
