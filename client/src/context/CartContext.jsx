import React, { createContext, useContext, useState, useEffect } from 'react';

const createSessionOrderId = () =>
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `ord-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

const CartContext = createContext();
export const useCart = () => useContext(CartContext);

export const CartProvider = ({ children }) => {
  const [cart, setCart] = useState(() => {
    try {
      const saved = localStorage.getItem('cart');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [orderId, setOrderId] = useState(() => {
    const saved = localStorage.getItem('orderId');
    if (saved) return saved;

    const newId = createSessionOrderId();
    localStorage.setItem('orderId', newId);
    return newId;
  });

  const [isMiniCartOpen, setMiniCartOpen] = useState(false);
  const [autoCloseMiniCart, setAutoCloseMiniCart] = useState(true);

  useEffect(() => {
    localStorage.setItem('cart', JSON.stringify(cart));
  }, [cart]);

  // Auto-close mini cart after delay
  useEffect(() => {
    if (isMiniCartOpen && autoCloseMiniCart) {
      const timer = setTimeout(() => setMiniCartOpen(false), 4000);
      return () => clearTimeout(timer);
    }
  }, [isMiniCartOpen, autoCloseMiniCart]);

  const addToCart = (product, qty = 1) => {
    setCart(prev => {
      const exists = prev.find(item => item._id === product._id);
      if (exists) {
        return prev.map(item =>
          item._id === product._id
            ? {
                ...item,
                quantity: item.quantity + qty,
                includeInstallation: Boolean(product.includeInstallation || item.includeInstallation),
              }
            : item
        );
      }
      return [
        ...prev,
        {
          ...product,
          quantity: qty,
          includeInstallation: Boolean(product.includeInstallation),
        },
      ];
    });

    // Open mini cart with animation
    setMiniCartOpen(true);
  };

  const updateQuantity = (id, quantity) => {
    setCart(prev =>
      prev.map(item =>
        item._id === id ? { ...item, quantity: Math.max(1, quantity) } : item
      )
    );
  };

  const toggleInstallation = (id) => {
    setCart(prev =>
      prev.map(item =>
        item._id === id
          ? { ...item, includeInstallation: !item.includeInstallation }
          : item
      )
    );
  };

  const removeFromCart = (id) => {
    setCart(prev => prev.filter(item => item._id !== id));
  };

  const clearCart = () => {
    setCart([]);
    localStorage.removeItem('cart');
    const newId = createSessionOrderId();
    setOrderId(newId);
    localStorage.setItem('orderId', newId);
  };

  const totalItems = cart.reduce((sum, item) => sum + item.quantity, 0);
  const totalCost = cart.reduce((sum, item) => sum + item.quantity * item.price, 0);
  const installationTotal = cart.reduce(
    (sum, item) =>
      sum +
      (item.includeInstallation && Number(item.installationFee) > 0
        ? Number(item.installationFee) * item.quantity
        : 0),
    0
  );

  return (
    <CartContext.Provider
      value={{
        cart,
        addToCart,
        updateQuantity,
        toggleInstallation,
        removeFromCart,
        clearCart,
        totalItems,
        totalCost,
        installationTotal,
        orderId,
        isMiniCartOpen,
        setMiniCartOpen,
        autoCloseMiniCart,
        setAutoCloseMiniCart
      }}
    >
      {children}
    </CartContext.Provider>
  );
};

export { CartContext };
