import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { FiShoppingCart } from 'react-icons/fi';
import { toast } from 'react-toastify';

import { useCart } from '../context/CartContext';
import { useCompare } from '../context/CompareContext';
import { apiUrl, extractProducts } from '../utils/api';
import { optimizeImageUrl } from '../utils/images';
import './Shop.css';

const IMG_FALLBACK =
  'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480"><rect width="100%" height="100%" fill="%23f2f2f2"/><text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" fill="%23999" font-family="Arial" font-size="20">No image</text></svg>';

const formatKES = (amount) => {
  if (amount == null || Number.isNaN(Number(amount))) return 'Ksh —';
  try {
    return `Ksh ${new Intl.NumberFormat('en-KE').format(Number(amount))}`;
  } catch {
    return `Ksh ${amount}`;
  }
};

const Shop = ({ presetPopular = false }) => {
  const { category: paramCategory, subcategory: paramSubcategory } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { addToCart } = useCart();
  const compareCtx = useCompare();

  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const activeCategory = paramCategory || searchParams.get('category') || '';
  const activeSubcategory = paramSubcategory || searchParams.get('subcategory') || '';
  const activeBrand = searchParams.get('brand') || '';
  const activeSearch = searchParams.get('search') || '';
  const activeSort = searchParams.get('sort') || (presetPopular ? 'popular' : 'newest');
  const activeMinPrice = searchParams.get('minPrice') || '';
  const activeMaxPrice = searchParams.get('maxPrice') || '';
  const activeInStock = searchParams.get('inStock') === 'true';
  const activePopular = presetPopular || searchParams.get('popular') === 'true';
  const activeSeasonal = searchParams.get('seasonal') === 'true';
  const activeBest = searchParams.get('best') === 'true';
  const page = Math.max(parseInt(searchParams.get('page') || '1', 10) || 1, 1);

  useEffect(() => {
    const ac = new AbortController();
    fetch(apiUrl('/api/categories'), { signal: ac.signal })
      .then((res) => (res.ok ? res.json() : []))
      .then((data) => setCategories(Array.isArray(data) ? data : []))
      .catch(() => {});
    return () => ac.abort();
  }, []);

  const availableSubcategories = useMemo(() => {
    if (!activeCategory) return [];
    const match = categories.find(
      (c) => c.name?.toLowerCase() === activeCategory.toLowerCase()
    );
    return match?.subcategories || [];
  }, [categories, activeCategory]);

  const availableBrands = useMemo(() => {
    const brandSet = new Set();
    const targetCats = activeCategory
      ? categories.filter((c) => c.name?.toLowerCase() === activeCategory.toLowerCase())
      : categories;
    for (const cat of targetCats) {
      for (const sub of cat.subcategories || []) {
        if (activeSubcategory && sub.name?.toLowerCase() !== activeSubcategory.toLowerCase()) {
          continue;
        }
        for (const b of sub.brands || []) {
          brandSet.add(b);
        }
      }
    }
    return Array.from(brandSet).sort();
  }, [categories, activeCategory, activeSubcategory]);

  const queryString = useMemo(() => {
    const params = new URLSearchParams();
    if (activeCategory) params.set('category', activeCategory);
    if (activeSubcategory) params.set('subcategory', activeSubcategory);
    if (activeBrand) params.set('brand', activeBrand);
    if (activeSearch.trim()) params.set('search', activeSearch.trim());
    if (activeMinPrice) params.set('minPrice', activeMinPrice);
    if (activeMaxPrice) params.set('maxPrice', activeMaxPrice);
    if (activeInStock) params.set('inStock', 'true');
    if (activePopular) params.set('popular', 'true');
    if (activeSeasonal) params.set('seasonal', 'true');
    if (activeBest) params.set('best', 'true');
    if (activeSort) params.set('sort', activeSort);
    params.set('page', String(page));
    params.set('limit', '12');
    return params.toString();
  }, [
    activeCategory,
    activeSubcategory,
    activeBrand,
    activeSearch,
    activeMinPrice,
    activeMaxPrice,
    activeInStock,
    activePopular,
    activeSeasonal,
    activeBest,
    activeSort,
    page,
  ]);

  useEffect(() => {
    const ac = new AbortController();
    setLoading(true);
    setError('');

    fetch(apiUrl(`/api/products?${queryString}`), { signal: ac.signal })
      .then((res) => {
        if (!res.ok) throw new Error(`Failed to load products (${res.status})`);
        return res.json();
      })
      .then((data) => {
        const list = extractProducts(data);
        setProducts(list);
        setTotal(typeof data?.total === 'number' ? data.total : list.length);
        setTotalPages(Math.max(Number(data?.totalPages || 1), 1));
      })
      .catch((err) => {
        if (err.name !== 'AbortError') {
          setError(err.message || 'Could not load products.');
        }
      })
      .finally(() => setLoading(false));

    return () => ac.abort();
  }, [queryString]);

  const updateParam = (updates) => {
    const next = new URLSearchParams(searchParams);
    for (const [key, val] of Object.entries(updates)) {
      if (val === '' || val === false || val === null || val === undefined) {
        next.delete(key);
      } else {
        next.set(key, String(val));
      }
    }
    if (!('page' in updates)) {
      next.delete('page');
    }

    if (paramCategory || paramSubcategory || presetPopular) {
      if ('category' in updates || 'subcategory' in updates) {
        const nextCat = updates.category ?? activeCategory;
        const nextSub = 'subcategory' in updates ? updates.subcategory : activeSubcategory;
        if (nextCat && !('category' in updates && !updates.category)) {
          next.set('category', nextCat);
        }
        if (nextSub) next.set('subcategory', nextSub);
      } else {
        if (activeCategory && !next.has('category')) next.set('category', activeCategory);
        if (activeSubcategory && !next.has('subcategory')) next.set('subcategory', activeSubcategory);
      }
      navigate(`/shop?${next.toString()}`);
      return;
    }

    setSearchParams(next);
  };

  const handleClearFilters = () => {
    navigate('/shop');
  };

  const handleAddToCart = (e, product) => {
    e.stopPropagation();
    if (!product?.inStock) {
      toast.warn('Sorry, this product is out of stock.');
      return;
    }
    addToCart(product);
    toast.success(`${product?.name || 'Item'} added to cart!`);
  };

  const pageTitle = activeSearch
    ? `Search results for "${activeSearch}"`
    : activeSubcategory
    ? `${activeCategory} — ${activeSubcategory}`
    : activeCategory
    ? activeCategory
    : activePopular
    ? 'Popular & Bestselling Products'
    : activeSeasonal
    ? 'Promotions & Seasonal Deals'
    : activeBest
    ? 'Top Picks & On Sale'
    : 'All Electronics';

  return (
    <div className="shop-page">
      <div className="shop-header">
        <div>
          <h1>{pageTitle}</h1>
          <p className="shop-count">
            {loading ? 'Loading catalog...' : `${total} product${total === 1 ? '' : 's'} found`}
          </p>
        </div>

        <div className="shop-sort">
          <label htmlFor="shop-sort-select">Sort by:</label>
          <select
            id="shop-sort-select"
            value={activeSort}
            onChange={(e) => updateParam({ sort: e.target.value })}
          >
            <option value="newest">Newest</option>
            <option value="popular">Popular</option>
            <option value="price_asc">Price: Low to High</option>
            <option value="price_desc">Price: High to Low</option>
            <option value="rating">Top Rated</option>
          </select>
        </div>
      </div>

      <div className="shop-layout">
        <aside className="shop-filters">
          <h3>Filters</h3>

          <div className="shop-filter-group">
            <label htmlFor="filter-category">Category</label>
            <select
              id="filter-category"
              value={activeCategory}
              onChange={(e) => updateParam({ category: e.target.value, subcategory: '', brand: '' })}
            >
              <option value="">All Categories</option>
              {categories.map((cat) => (
                <option key={cat._id || cat.name} value={cat.name}>
                  {cat.name}
                </option>
              ))}
            </select>
          </div>

          {availableSubcategories.length > 0 && (
            <div className="shop-filter-group">
              <label htmlFor="filter-subcategory">Subcategory</label>
              <select
                id="filter-subcategory"
                value={activeSubcategory}
                onChange={(e) => updateParam({ subcategory: e.target.value, brand: '' })}
              >
                <option value="">All Subcategories</option>
                {availableSubcategories.map((sub) => (
                  <option key={sub.name} value={sub.name}>
                    {sub.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {availableBrands.length > 0 && (
            <div className="shop-filter-group">
              <label htmlFor="filter-brand">Brand</label>
              <select
                id="filter-brand"
                value={activeBrand}
                onChange={(e) => updateParam({ brand: e.target.value })}
              >
                <option value="">All Brands</option>
                {availableBrands.map((brand) => (
                  <option key={brand} value={brand}>
                    {brand}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="shop-filter-group">
            <label htmlFor="filter-min-price">Price Range (Ksh)</label>
            <div className="shop-price-row">
              <input
                id="filter-min-price"
                type="number"
                min="0"
                placeholder="Min"
                value={activeMinPrice}
                onChange={(e) => updateParam({ minPrice: e.target.value })}
              />
              <input
                aria-label="Maximum price"
                type="number"
                min="0"
                placeholder="Max"
                value={activeMaxPrice}
                onChange={(e) => updateParam({ maxPrice: e.target.value })}
              />
            </div>
          </div>

          <label className="shop-checkbox">
            <input
              type="checkbox"
              checked={activeInStock}
              onChange={(e) => updateParam({ inStock: e.target.checked })}
            />
            In Stock Only
          </label>

          <button type="button" className="shop-clear-btn" onClick={handleClearFilters}>
            Clear Filters
          </button>
        </aside>

        <section>
          {loading ? (
            <div className="shop-state">Loading products...</div>
          ) : error ? (
            <div className="shop-state">{error}</div>
          ) : products.length === 0 ? (
            <div className="shop-state">
              <p>No products match your current filters.</p>
              <button type="button" className="shop-clear-btn" onClick={handleClearFilters}>
                Browse All Products
              </button>
            </div>
          ) : (
            <>
              <div className="shop-grid">
                {products.map((product) => (
                  <div
                    key={product._id}
                    className="shop-card"
                    role="button"
                    tabIndex={0}
                    onClick={() => navigate(`/product/${product._id}`)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        navigate(`/product/${product._id}`);
                      }
                    }}
                  >
                    <img
                      className="shop-card-img"
                      src={optimizeImageUrl(product?.photoUrls?.[0], { width: 600 }) || IMG_FALLBACK}
                      alt={product?.name || 'Product'}
                      loading="lazy"
                      onError={(e) => {
                        e.currentTarget.src = IMG_FALLBACK;
                      }}
                    />
                    <div className="shop-card-body">
                      {product?.brand && <span className="shop-card-brand">{product.brand}</span>}
                      <h3 className="shop-card-title">{product?.name || 'Unnamed item'}</h3>
                      <p className="shop-card-price">{formatKES(product?.price)}</p>
                      <span className={`shop-card-stock ${product?.inStock ? 'in' : 'out'}`}>
                        {product?.inStock ? 'In Stock' : 'Out of Stock'}
                      </span>
                      <span className="shop-card-meta">
                        {Number(product?.reviewsCount) > 0
                          ? `★ ${Number(product.ratingAverage || 0).toFixed(1)} (${product.reviewsCount} review${product.reviewsCount === 1 ? '' : 's'})`
                          : 'No reviews yet'}
                      </span>
                      <button
                        type="button"
                        className="shop-card-btn"
                        disabled={!product?.inStock}
                        onClick={(e) => handleAddToCart(e, product)}
                      >
                        <FiShoppingCart /> Add to Cart
                      </button>
                      {compareCtx && (
                        <button
                          type="button"
                          className="shop-clear-btn"
                          style={{ marginTop: '0.35rem', fontSize: '0.82rem' }}
                          onClick={(e) => {
                            e.stopPropagation();
                            const { added, limitReached } = compareCtx.toggleCompare(product);
                            if (limitReached) toast.warn('You can compare up to 4 products.');
                            else if (added) toast.success('Added to compare list.');
                          }}
                        >
                          {compareCtx.isInCompare(product._id) ? 'In Compare' : 'Compare'}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {totalPages > 1 && (
                <div className="shop-pagination">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => updateParam({ page: page - 1 })}
                  >
                    Previous
                  </button>
                  <span>
                    Page {page} of {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={page >= totalPages}
                    onClick={() => updateParam({ page: page + 1 })}
                  >
                    Next
                  </button>
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
};

export default Shop;
