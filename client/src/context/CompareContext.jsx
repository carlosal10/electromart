import React, { createContext, useContext, useEffect, useState } from 'react';

const MAX_COMPARE_ITEMS = 4;
const STORAGE_KEY = 'electromart_compare';

const CompareContext = createContext();

export const useCompare = () => useContext(CompareContext);

export const CompareProvider = ({ children }) => {
  const [compareList, setCompareList] = useState(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.slice(0, MAX_COMPARE_ITEMS) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(compareList));
    } catch {
      // Ignore storage quota errors
    }
  }, [compareList]);

  const isInCompare = (id) => compareList.some((item) => item._id === id);

  const toggleCompare = (product) => {
    if (!product?._id) return { added: false, limitReached: false };
    if (isInCompare(product._id)) {
      setCompareList((prev) => prev.filter((item) => item._id !== product._id));
      return { added: false, limitReached: false };
    }
    if (compareList.length >= MAX_COMPARE_ITEMS) {
      return { added: false, limitReached: true };
    }
    setCompareList((prev) => [...prev, product]);
    return { added: true, limitReached: false };
  };

  const removeFromCompare = (id) => {
    setCompareList((prev) => prev.filter((item) => item._id !== id));
  };

  const clearCompare = () => {
    setCompareList([]);
  };

  return (
    <CompareContext.Provider
      value={{
        compareList,
        maxCompareItems: MAX_COMPARE_ITEMS,
        isInCompare,
        toggleCompare,
        removeFromCompare,
        clearCompare,
      }}
    >
      {children}
    </CompareContext.Provider>
  );
};

export { CompareContext };
