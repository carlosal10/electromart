import React, { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { FiTruck, FiShoppingCart, FiHeart, FiX } from 'react-icons/fi';
import { toast } from 'react-toastify';
import { useCart } from '../context/CartContext';
import { api, apiUrl, extractProducts } from '../utils/api';
import ReviewSection from './ReviewSection';
import './ProductDetail.css';

const fallbackImage = '/images/fallback.jpg';

const ProductDetail = () => {
  const { id } = useParams();
  const [product, setProduct] = useState(null);
  const [suggestions, setSuggestions] = useState([]);
  const [selectedColor, setSelectedColor] = useState('');
  const [selectedSize, setSelectedSize] = useState('');
  const [mainImage, setMainImage] = useState('');
  const [zoomed, setZoomed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const { addToCart } = useCart();

  useEffect(() => {
    const fetchProduct = async () => {
      try {
        const res = await fetch(apiUrl(`/api/products/${id}`));
        if (!res.ok) throw new Error('Product not found');
        const data = await res.json();
        setProduct(data);
        setMainImage(data.photoUrls?.[0] || fallbackImage);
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
    if (!product.inStock) {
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
      selectedColor,
      selectedSize,
    });

    toast.success(`${product.name} added to cart!`);
  };

  const handleImageClick = (url) => {
    setMainImage(url);
  };

  if (loading) return <p className="loading">Loading product...</p>;
  if (error) return <p className="error">{error}</p>;

  return (
    <div className="product-detail-container">
      {/* ðŸ” Image Zoom Overlay */}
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
            <img src={mainImage} alt="Zoom" className="zoomed-image" />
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
                src={mainImage}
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
                  src={url}
                  alt={`thumb-${i}`}
                  className={`thumbnail ${mainImage === url ? 'active' : ''}`}
                  onError={(e) => (e.target.src = fallbackImage)}
                />
              </button>
            ))}
          </div>
        </div>

        <div className="product-info">
          <h2>{product.name}</h2>
          <p className="price">Ksh {product.price.toLocaleString()}</p>
          {product.originalPrice && product.discount && (
            <p className="discount">
              Was Ksh {product.originalPrice.toLocaleString()} – Save {product.discount}%
            </p>
          )}
          <p className={`stock ${product.inStock ? 'in' : 'out'}`}>
            {product.inStock ? 'In Stock' : 'Out of Stock'}
          </p>

          <p className="description">{product.description}</p>

          {product.features && (
            <div className="specs">
              <h4>Specifications</h4>
              <ul>
                {product.features.split('\n').map((f, i) => (
                  <li key={i}>{f}</li>
                ))}
              </ul>
            </div>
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

          <button className="add-to-cart-btn" onClick={handleAddToCart}>
            <FiShoppingCart size={18} /> Add to Cart
          </button>
        </div>
      </div>

      <ReviewSection productId={id} />

      <div className="product-suggestions">
        <h3>Other Products You May Like</h3>
        <div className="suggestion-grid">
          {suggestions.map((s) => (
            <Link to={`/product/${s._id}`} key={s._id} className="suggestion-card">
              <img
                src={s.photoUrls?.[0] || fallbackImage}
                alt={s.name}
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
