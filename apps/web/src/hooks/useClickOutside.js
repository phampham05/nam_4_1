import { useEffect, useRef } from 'react';

/** Gọi onOutside khi người dùng bấm ra ngoài phần tử (dùng để đóng menu thả xuống) */
export function useClickOutside(onOutside, enabled = true) {
  const ref = useRef(null);
  const handlerRef = useRef(onOutside);
  handlerRef.current = onOutside;

  useEffect(() => {
    if (!enabled) return undefined;
    const onPointerDown = (event) => {
      if (ref.current && !ref.current.contains(event.target)) handlerRef.current();
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [enabled]);

  return ref;
}
