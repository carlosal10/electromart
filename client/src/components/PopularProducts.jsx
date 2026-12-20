// src/components/PopularProducts.jsx
import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { FiShoppingCart, FiTruck, FiStar } from 'react-icons/fi';
import { toast } from 'react-toastify';
import { useCart } from '../context/CartContext';
import { apiUrl, extractProducts } from '../utils/api';
import './PopularProducts.css';

const PopularProducts = ({ limit = 8 }) => {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();
  const { addToCart } = useCart();

  useEffect(() => {
    fetch(apiUrl(`/api/products?popular=true&limit=${limit}`))
      .then(res => {
        if (!res.ok) throw new Error(`Popular products ${res.status}`);
        return res.json();
      })
      .then(data => setProducts(extractProducts(data)))
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [limit]);

  const handleCardClick = (id) => {
    navigate(`/product/${id}`);
  };

  const handleAddToCart = (e, product) => {
    e.stopPropagation();

    if (!product.inStock) {
      toast.warn('Sorry, this product is out of stock.');
      return;
    }

    addToCart(product);
    toast.success(`${product.name} added to cart!`);
  };

  return (
    <section className="popularProducts">
      <h2 className="heading">Possibly You May Be Interested</h2>

      <div className="productGrid">
        {loading
          ? [...Array(limit)].map((_, i) => (
            <div key={i} className="card skeleton" />
          ))
          : products.map(product => (
            <div
              key={product._id}
              className={`card ${!product.inStock ? 'disabled' : ''}`}
              role="button"
              tabIndex={0}
              onClick={() => handleCardClick(product._id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  handleCardClick(product._id);
                }
              }}
            >
              <div className="imageWrapper">
                <img
                  src={product.photoUrls?.[0]}
                  alt={product.name}
                  loading="lazy"
                  onError={(e) => { e.target.src = '/images/fallback.jpg'; }}
                />
              </div>

              <div className="cardBody">
                <h3>{product.name}</h3>
                <p className="code">Code: {product._id.slice(-6)}</p>

                <p className="price">
                  Ksh {product.price.toLocaleString()}
                  {product.discount && product.originalPrice && (
                    <span className="original">
                      <s>Ksh {product.originalPrice.toLocaleString()}</s>
                    </span>
                  )}
                </p>

                {product.discount && (
                  <span className="discount">Save {product.discount}%</span>
                )}

                <p className={`stock ${product.inStock ? 'inStock' : 'outOfStock'}`}>
                  {product.inStock ? 'In Stock' : 'Out of Stock'}
                </p>

                <p className="rating">
                  <FiStar />{' '}
                  {Number(product.reviewsCount) > 0
                    ? `${Number(product.ratingAverage || 0).toFixed(1)} (${product.reviewsCount} review${product.reviewsCount === 1 ? '' : 's'})`
                    : 'No reviews yet'}
                </p>

                {product.freeShipping && (
                  <p className="shipping">
                    <FiTruck /> Free Shipping
                  </p>
                )}

                <button
                  className="cartBtn"
                  disabled={!product.inStock}
                  onClick={(e) => handleAddToCart(e, product)}
                >
                  <FiShoppingCart style={{ marginRight: '8px' }} />
                  Add to Cart
                </button>
              </div>
            </div>
          ))}
      </div>

      <div className="viewAll">
        <Link to="/products/popular" className="viewAllBtn">
          View All Popular
        </Link>
      </div>
    </section>
  );
};

export default PopularProducts;
