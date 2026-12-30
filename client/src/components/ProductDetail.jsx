import React, { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { FiTruck, FiShoppingCart, FiHeart, FiX } from 'react-icons/fi';
import { toast } from 'react-toastify';
import { useCart } from '../context/CartContext';
import { useCompare } from '../context/CompareContext';
import { api, apiUrl, extractProducts } from '../utils/api';
import { optimizeImageUrl } from '../utils/images';
import { recordRecentlyViewed } from '../utils/recentlyViewed';
import ReviewSection from './ReviewSection';
import RecentlyViewed from './RecentlyViewed';
import './ProductDetail.css';

const fallbackImage = '/images/fallback.jpg';
const SUPPORT_WHATSAPP_NUMBER = '254712345678';

const formatCondition = (condition) => {
  if (condition === 'refurbished') return 'Certified Refurbished';
  if (condition === 'open-box') return 'Open Box';
  return 'Brand New';
};

const ProductDetail = () => {
  const { id } = useParams();
  const [product, setProduct] = useState(null);
  const [suggestions, setSuggestions] = useState([]);
  const [selectedColor, setSelectedColor] = useState('');
  const [selectedSize, setSelectedSize] = useState('');
  const [selectedVariant, setSelectedVariant] = useState(null);
  const [includeInstallation, setIncludeInstallation] = useState(false);
  const [mainImage, setMainImage] = useState('');
  const [zoomed, setZoomed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [alertEmail, setAlertEmail] = useState('');
  const [alertPhone, setAlertPhone] = useState('');
  const [submittingAlert, setSubmittingAlert] = useState(false);
  const [alertSubscribed, setAlertSubscribed] = useState(false);

  const { addToCart } = useCart();
  const compareCtx = useCompare();

  useEffect(() => {
    setAlertSubscribed(false);
    setIncludeInstallation(false);
    setSelectedVariant(null);
    const fetchProduct = async () => {
      try {
        const res = await fetch(apiUrl(`/api/products/${id}`));
        if (!res.ok) throw new Error('Product not found');
        const data = await res.json();
        setProduct(data);
        setMainImage(data.photoUrls?.[0] || fallbackImage);
        if (Array.isArray(data.variants) && data.variants.length > 0) {
          setSelectedVariant(data.variants[0]);
        }
        recordRecentlyViewed(data);
        setError('');
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    };

    const fetchSuggestions = async () => {
      try {
        const res = await fetch(apiUrl('/api/products?limit=6'));
        if (!res.ok) throw new Error('Failed to load suggestions');
        const data = await res.json();
        setSuggestions(extractProducts(data));
      } catch {
        setSuggestions([]);
      }
    };

    fetchProduct();
    fetchSuggestions();
  }, [id]);

  const handleAddToCart = () => {
    const activeStockAvailable = selectedVariant
      ? selectedVariant.stock === undefined || selectedVariant.stock > 0
      : Boolean(product.inStock);

    if (!product.inStock || !activeStockAvailable) {
      toast.warn('This product is out of stock.');
      return;
    }

    if (product.colors?.length > 0 && !selectedColor) {
      toast.error('Please select a color.');
      return;
    }

    if (product.sizes?.length > 0 && !selectedSize) {
      toast.error('Please select a size.');
      return;
    }

    addToCart({
      ...product,
      ...(selectedVariant
        ? {
            price: selectedVariant.price,
            sku: selectedVariant.sku || product.sku,
            variantLabel: selectedVariant.label,
            name: `${product.name} (${selectedVariant.label})`,
          }
        : {}),
      selectedColor,
      selectedSize,
      includeInstallation: Boolean(includeInstallation && Number(product.installationFee) > 0),
    });

    toast.success(`${product.name} added to cart!`);
  };

  const handleToggleCompare = () => {
    if (!compareCtx || !product) return;
    const { added, limitReached } = compareCtx.toggleCompare(product);
    if (limitReached) {
      toast.warn('You can compare up to 4 products at once.');
    } else if (added) {
      toast.success('Added to comparison list.');
    } else {
      toast.info('Removed from comparison list.');
    }
  };

  const handleImageClick = (url) => {
    setMainImage(url);
  };

  const handleStockAlertSubmit = async (e) => {
    e.preventDefault();
    if (!alertEmail.trim() && !alertPhone.trim()) {
      toast.warn('Enter an email address or phone number.');
      return;
    }
    setSubmittingAlert(true);
    try {
      await api.post('/api/stock-alerts', {
        productId: product._id,
        ...(alertEmail.trim() ? { email: alertEmail.trim() } : {}),
        ...(alertPhone.trim() ? { phone: alertPhone.trim() } : {}),
      });
      setAlertSubscribed(true);
      setAlertEmail('');
      setAlertPhone('');
      toast.success('You will be notified as soon as this item is back in stock!');
    } catch (err) {
      toast.error(err.message || 'Could not subscribe for back-in-stock alerts.');
    } finally {
      setSubmittingAlert(false);
    }
  };

  if (loading) return <p className="loading">Loading product...</p>;
  if (error) return <p className="error">{error}</p>;

  const specEntries =
    product?.specs && typeof product.specs === 'object' ? Object.entries(product.specs) : [];
  const inCompare = compareCtx ? compareCtx.isInCompare(product._id) : false;
  const pageUrl = typeof window !== 'undefined' ? window.location.href : '';
  const whatsappText = encodeURIComponent(
    `Hi Electromart, I have a question about ${product.name}${product.sku ? ` (SKU: ${product.sku})` : ''}${pageUrl ? ` — ${pageUrl}` : ''}`
  );
  const whatsappUrl = `https://wa.me/${SUPPORT_WHATSAPP_NUMBER}?text=${whatsappText}`;

  return (
    <div className="product-detail-container">
      {zoomed && (
        <div
          className="zoom-overlay"
          role="button"
          tabIndex={0}
          aria-label="Close zoomed image"
          onClick={() => setZoomed(false)}
          onKeyDown={(e) => {
            if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
              setZoomed(false);
            }
          }}
        >
          <div className="zoom-content" role="presentation" onClick={(e) => e.stopPropagation()}>
            <button type="button" className="zoom-close" onClick={() => setZoomed(false)} aria-label="Close zoom">
              <FiX size={24} />
            </button>
            <img src={optimizeImageUrl(mainImage, { width: 1600 })} alt="Zoom" className="zoomed-image" />
          </div>
        </div>
      )}

      <div className="product-detail-main">
        <div className="product-image-section">
          <div className="main-image-wrapper">
            <button
              type="button"
              onClick={() => setZoomed(true)}
              style={{ border: 'none', background: 'transparent', padding: 0, width: '100%', cursor: 'zoom-in' }}
              aria-label={`Zoom ${product.name}`}
            >
              <img
                src={optimizeImageUrl(mainImage, { width: 1000 })}
                alt={product.name}
                className="main-image"
                onError={(e) => (e.target.src = fallbackImage)}
              />
            </button>
            <button type="button" className="wishlist-btn" title="Add to wishlist" onClick={async () => { if (!localStorage.getItem("token")) { toast.info("Please login to save items to your wishlist."); return; } try { await api.post("/api/wishlist/add/" + id); toast.success("Added to wishlist!"); } catch (err) { console.error("Failed to add to wishlist", err); toast.error(err.message || "Failed to add to wishlist"); } }}>
              <FiHeart size={20} />
            </button>
          </div>

          <div className="thumbnail-strip">
            {product.photoUrls?.map((url, i) => (
              <button
                key={i}
                type="button"
                onClick={() => handleImageClick(url)}
                style={{ border: 'none', background: 'transparent', padding: 0, cursor: 'pointer' }}
                aria-label={`View image ${i + 1}`}
              >
                <img
                  src={optimizeImageUrl(url, { width: 200 })}
                  alt={`thumb-${i}`}
                  loading="lazy"
                  className={`thumbnail ${mainImage === url ? 'active' : ''}`}
                  onError={(e) => (e.target.src = fallbackImage)}
                />
              </button>
            ))}
          </div>
        </div>

        <div className="product-info">
          <h2>{product.name}</h2>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.6rem', fontSize: '0.82rem' }}>
            <span style={{ padding: '0.2rem 0.55rem', borderRadius: '999px', background: '#e0f2fe', color: '#0369a1', fontWeight: 600 }}>
              {formatCondition(product.condition)}
            </span>
            {Number(product.warrantyMonths ?? 12) > 0 && (
              <span style={{ padding: '0.2rem 0.55rem', borderRadius: '999px', background: '#dcfce7', color: '#166534', fontWeight: 600 }}>
                {product.warrantyMonths ?? 12}-Month Warranty
              </span>
            )}
            {(selectedVariant?.sku || product.sku) && (
              <span style={{ padding: '0.2rem 0.55rem', borderRadius: '999px', background: '#f1f5f9', color: '#475569' }}>
                SKU: {selectedVariant?.sku || product.sku}
              </span>
            )}
          </div>

          <p className="price">
            Ksh {Number(selectedVariant ? selectedVariant.price : product.price).toLocaleString()}
          </p>
          {product.originalPrice && product.discount && !selectedVariant && (
            <p className="discount">
              Was Ksh {product.originalPrice.toLocaleString()} – Save {product.discount}%
            </p>
          )}
          <p className={`stock ${product.inStock ? 'in' : 'out'}`}>
            {product.inStock ? 'In Stock' : 'Out of Stock'}
          </p>

          {Array.isArray(product.variants) && product.variants.length > 0 && (
            <div style={{ margin: '0.85rem 0' }} role="group" aria-label="Select product variant">
              <p style={{ margin: '0 0 0.45rem', fontWeight: 600, fontSize: '0.9rem' }}>
                Option / Variant:
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                {product.variants.map((variant) => {
                  const isActive = selectedVariant?.label === variant.label;
                  const out = typeof variant.stock === 'number' && variant.stock <= 0;
                  return (
                    <button
                      key={variant.label}
                      type="button"
                      disabled={out}
                      onClick={() => setSelectedVariant(variant)}
                      style={{
                        padding: '0.45rem 0.85rem',
                        borderRadius: '8px',
                        border: isActive ? '2px solid #0f172a' : '1px solid #cbd5e1',
                        background: isActive ? '#0f172a' : '#ffffff',
                        color: isActive ? '#ffffff' : '#0f172a',
                        fontWeight: 600,
                        fontSize: '0.85rem',
                        cursor: out ? 'not-allowed' : 'pointer',
                        opacity: out ? 0.5 : 1,
                      }}
                    >
                      {variant.label} — Ksh {Number(variant.price).toLocaleString()}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <p className="description">{product.description}</p>

          {specEntries.length > 0 && (
            <div className="specs" style={{ marginBottom: '1rem' }}>
              <h4>Technical Specifications</h4>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.9rem' }}>
                <tbody>
                  {specEntries.map(([key, val]) => (
                    <tr key={key} style={{ borderBottom: '1px solid #e2e8f0' }}>
                      <th style={{ textAlign: 'left', padding: '0.4rem 0.5rem', color: '#475569', width: '40%' }}>
                        {key}
                      </th>
                      <td style={{ padding: '0.4rem 0.5rem' }}>{val}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {product.features && (
            <div className="specs">
              <h4>Key Highlights</h4>
              <ul>
                {product.features.split('\n').map((f, i) => (
                  <li key={i}>{f}</li>
                ))}
              </ul>
            </div>
          )}

          {Array.isArray(product.whatsInTheBox) && product.whatsInTheBox.length > 0 && (
            <div className="specs">
              <h4>What&apos;s in the Box</h4>
              <ul>
                {product.whatsInTheBox.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            </div>
          )}

          {Number(product.installationFee) > 0 && (
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                fontSize: '0.92rem',
                color: '#0f172a',
                background: '#f0f9ff',
                border: '1px solid #bae6fd',
                padding: '0.6rem 0.85rem',
                borderRadius: '8px',
                cursor: 'pointer',
                marginBottom: '0.75rem',
              }}
            >
              <input
                type="checkbox"
                checked={includeInstallation}
                onChange={(e) => setIncludeInstallation(e.target.checked)}
              />
              <span>
                Add Professional Installation (+ Ksh {Number(product.installationFee).toLocaleString()})
              </span>
            </label>
          )}

          {product.colors?.length > 0 && (
            <div className="variation">
              <label htmlFor="product-color-select">Color:</label>
              <select
                id="product-color-select"
                value={selectedColor}
                onChange={(e) => setSelectedColor(e.target.value)}
              >
                <option value="">Select</option>
                {product.colors.map((color, idx) => (
                  <option key={idx} value={color}>{color}</option>
                ))}
              </select>
            </div>
          )}

          {product.sizes?.length > 0 && (
            <div className="variation">
              <label htmlFor="product-size-select">Size:</label>
              <select
                id="product-size-select"
                value={selectedSize}
                onChange={(e) => setSelectedSize(e.target.value)}
              >
                <option value="">Select</option>
                {product.sizes.map((size, idx) => (
                  <option key={idx} value={size}>{size}</option>
                ))}
              </select>
            </div>
          )}

          {product.freeShipping && (
            <div className="shipping-badge">
              <FiTruck size={18} /> Free Shipping Available
            </div>
          )}

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.65rem', marginTop: '0.75rem' }}>
            <button type="button" className="add-to-cart-btn" onClick={handleAddToCart}>
              <FiShoppingCart size={18} /> Add to Cart
            </button>
            {compareCtx && (
              <button
                type="button"
                onClick={handleToggleCompare}
                style={{
                  padding: '0.65rem 1rem',
                  borderRadius: '6px',
                  border: '1px solid #cbd5e1',
                  background: inCompare ? '#0f172a' : '#ffffff',
                  color: inCompare ? '#ffffff' : '#0f172a',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                {inCompare ? 'In Compare List' : 'Compare'}
              </button>
            )}
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                padding: '0.65rem 1rem',
                borderRadius: '6px',
                background: '#16a34a',
                color: '#ffffff',
                textDecoration: 'none',
                fontWeight: 600,
              }}
            >
              Ask Specialist on WhatsApp
            </a>
          </div>

          {(!product.inStock || product.stock === 0) && (
            <div
              style={{
                marginTop: '1rem',
                padding: '1rem',
                borderRadius: '8px',
                border: '1px solid #fecaca',
                background: '#fef2f2',
              }}
            >
              <h4 style={{ margin: '0 0 0.4rem', color: '#991b1b' }}>Notify Me When Back in Stock</h4>
              {alertSubscribed ? (
                <p style={{ margin: 0, color: '#166534', fontWeight: 600 }}>
                  You&apos;re on the restock list! We&apos;ll notify you as soon as this item arrives.
                </p>
              ) : (
                <form
                  onSubmit={handleStockAlertSubmit}
                  style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}
                >
                  <input
                    type="email"
                    aria-label="Restock alert email"
                    placeholder="Email address"
                    value={alertEmail}
                    onChange={(e) => setAlertEmail(e.target.value)}
                    style={{ padding: '0.45rem 0.65rem', borderRadius: '6px', border: '1px solid #cbd5e1', flex: '1 1 180px' }}
                  />
                  <input
                    type="tel"
                    aria-label="Restock alert phone"
                    placeholder="Phone (e.g. 0712345678)"
                    value={alertPhone}
                    onChange={(e) => setAlertPhone(e.target.value)}
                    style={{ padding: '0.45rem 0.65rem', borderRadius: '6px', border: '1px solid #cbd5e1', flex: '1 1 160px' }}
                  />
                  <button
                    type="submit"
                    disabled={submittingAlert}
                    style={{
                      padding: '0.5rem 0.9rem',
                      borderRadius: '6px',
                      border: 'none',
                      background: '#dc2626',
                      color: '#ffffff',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    {submittingAlert ? 'Saving...' : 'Notify Me'}
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </div>

      <ReviewSection productId={id} />

      <RecentlyViewed excludeId={id} />

      <div className="product-suggestions">
        <h3>Other Products You May Like</h3>
        <div className="suggestion-grid">
          {suggestions.map((s) => (
            <Link to={`/product/${s._id}`} key={s._id} className="suggestion-card">
              <img
                src={optimizeImageUrl(s.photoUrls?.[0], { width: 400 }) || fallbackImage}
                alt={s.name}
                loading="lazy"
                onError={(e) => (e.target.src = fallbackImage)}
              />
              <h4>{s.name}</h4>
              <p>Ksh {s.price.toLocaleString()}</p>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
};

export default ProductDetail;
