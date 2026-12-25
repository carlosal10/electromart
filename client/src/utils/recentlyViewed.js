const STORAGE_KEY = 'electromart_recently_viewed';
const MAX_ITEMS = 8;

export const getRecentlyViewed = (excludeId) => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const list = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(list)) return [];
    return excludeId ? list.filter((item) => item && item._id !== excludeId) : list;
  } catch {
    return [];
  }
};

export const recordRecentlyViewed = (product) => {
  if (!product?._id || !product?.name) return [];
  try {
    const existing = getRecentlyViewed();
    const snapshot = {
      _id: product._id,
      name: product.name,
      price: Number(product.price || 0),
      brand: product.brand || '',
      inStock: product.inStock !== false,
      photoUrl: product.photoUrls?.[0] || product.photoUrl || '',
    };
    const next = [snapshot, ...existing.filter((item) => item._id !== product._id)].slice(0, MAX_ITEMS);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    return next;
  } catch {
    return [];
  }
};

export const clearRecentlyViewed = () => {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage errors in restricted environments
  }
};
