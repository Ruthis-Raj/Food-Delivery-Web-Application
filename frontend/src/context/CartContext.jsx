import { createContext, useContext, useState } from 'react';

const CartContext = createContext();

export function CartProvider({ children }) {
  const [cart, setCart] = useState([]);

  const addToCart = (item, restaurantId) => {
    setCart((prev) => {
      const sameRestaurant = prev.length === 0 || prev[0].restaurantId === restaurantId;
      const base = sameRestaurant ? prev : [];
      const found = base.find((c) => c.id === item.id);
      if (found) {
        return base.map((c) => (c.id === item.id ? { ...c, qty: c.qty + 1 } : c));
      }
      return [...base, { id: item.id, name: item.name, price: Number(item.price), qty: 1, restaurantId }];
    });
  };

  const changeQty = (id, change) => {
    setCart((prev) =>
      prev.map((c) => (c.id === id ? { ...c, qty: c.qty + change } : c)).filter((c) => c.qty > 0)
    );
  };

  const clearCart = () => setCart([]);
  const total = cart.reduce((sum, c) => sum + c.price * c.qty, 0);

  return (
    <CartContext.Provider value={{ cart, addToCart, changeQty, clearCart, total }}>
      {children}
    </CartContext.Provider>
  );
}

export const useCart = () => useContext(CartContext);
