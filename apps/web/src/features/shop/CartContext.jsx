import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../auth/AuthContext.jsx';
import { shopApi } from './shopApi.js';

const CartContext = createContext(null);
const EMPTY = { items: [], totalItems: 0, totalQuantity: 0, totalPrice: 0 };

/** Giỏ hàng dùng chung cho header (số lượng) và các trang khách. Chưa đăng nhập -> giỏ rỗng. */
export function CartProvider({ children }) {
  const { status } = useAuth();
  const [cart, setCart] = useState(EMPTY);

  const refresh = useCallback(async () => {
    if (status !== 'authenticated') {
      setCart(EMPTY);
      return EMPTY;
    }
    const next = (await shopApi.cart()) ?? EMPTY;
    setCart(next);
    return next;
  }, [status]);

  useEffect(() => {
    refresh().catch(() => setCart(EMPTY));
  }, [refresh]);

  const value = useMemo(() => ({ cart, setCart, refresh }), [cart, refresh]);
  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const context = useContext(CartContext);
  if (!context) throw new Error('useCart phải dùng bên trong <CartProvider>');
  return context;
}
