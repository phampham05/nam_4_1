import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import MaterialIcon from './MaterialIcon.jsx';

const ToastContext = createContext(null);
let nextId = 1;

const STYLES = {
  success: { icon: 'check_circle', color: 'text-emerald-500' },
  error: { icon: 'error', color: 'text-red-500' },
  info: { icon: 'info', color: 'text-blue-500' },
};

/** Thông báo nhỏ góc màn hình, tự ẩn sau vài giây */
export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  const dismiss = useCallback((id) => setToasts((list) => list.filter((t) => t.id !== id)), []);

  const show = useCallback(
    (type, message) => {
      const id = nextId++;
      setToasts((list) => [...list.slice(-3), { id, type, message }]);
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
      <div className="pointer-events-none fixed right-4 bottom-4 z-[60] flex w-[calc(100%-2rem)] max-w-sm flex-col gap-2" aria-live="polite">
        {toasts.map((toast) => {
          const style = STYLES[toast.type] ?? STYLES.info;
          return (
            <div key={toast.id} role="status" className="pointer-events-auto flex items-start gap-3 rounded-xl bg-white px-4 py-3 text-sm text-slate-700 shadow-lg ring-1 ring-slate-900/10">
              <MaterialIcon className={`text-[20px] ${style.color}`} fill>
                {style.icon}
              </MaterialIcon>
              <span className="flex-1 pt-0.5">{toast.message}</span>
              <button type="button" aria-label="Đóng thông báo" className="text-slate-400 hover:text-slate-700" onClick={() => dismiss(toast.id)}>
                <MaterialIcon className="text-[18px]">close</MaterialIcon>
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
