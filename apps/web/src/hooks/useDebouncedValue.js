import { useEffect, useState } from 'react';

/** Trả về giá trị sau khi người dùng ngừng gõ `delay` ms (tránh gọi API mỗi lần gõ 1 chữ) */
export function useDebouncedValue(value, delay = 350) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}
