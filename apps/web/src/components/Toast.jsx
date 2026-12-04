import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import MaterialIcon from './MaterialIcon.jsx';

const ToastContext = createContext(null);
let nextId = 1;

const STYLES = {
  success: { wrap: 'border-green-200 bg-green-50 text-green-800', icon: 'check_circle' },
  error: { wrap: 'border-red-200 bg-red-50 text-red-800', icon: 'error' },
  info: { wrap: 'border-blue-200 bg-blue-50 text-blue-800', icon: 'info' },
};

/** Thông báo nhỏ góc màn hình, tự ẩn sau vài giây */
export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  const dismiss = useCallback((id) => setToasts((list) => list.filter((t) => t.id !== id)), []);

  const show = useCallback(
    (type, message) => {
      const id = nextId++;
      setToasts((list) => [...list, { id, type, message }]);
      setTimeout(() => dismiss(id), 4000);
    },
    [dismiss],
  );

  const value = useMemo(
    () => ({
      success: (message) => show('success', message),
      error: (message) => show('error', message),
      info: (message) => show('info', message),
    }),
    [show],
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="fixed right-6 bottom-6 z-[60] flex w-80 flex-col gap-2" aria-live="polite">
        {toasts.map((toast) => {
          const style = STYLES[toast.type] ?? STYLES.info;
          return (
            <div key={toast.id} role="status" className={`flex items-start gap-2 rounded-lg border px-4 py-3 text-sm shadow-lg ${style.wrap}`}>
              <MaterialIcon className="text-lg">{style.icon}</MaterialIcon>
              <span className="flex-1">{toast.message}</span>
              <button type="button" aria-label="Đóng thông báo" onClick={() => dismiss(toast.id)}>
                <MaterialIcon className="text-base">close</MaterialIcon>
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) throw new Error('useToast phải được dùng bên trong <ToastProvider>');
  return context;
}
