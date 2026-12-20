import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'react-toastify';

import { useCompare } from '../context/CompareContext';
import { useCart } from '../context/CartContext';
import './ComparePage.css';

const formatKES = (amount) =>
  `Ksh ${new Intl.NumberFormat('en-KE').format(Number(amount || 0))}`;

const formatCondition = (cond) => {
  if (cond === 'refurbished') return 'Certified Refurbished';
  if (cond === 'open-box') return 'Open Box';
  return 'Brand New';
};

const ComparePage = () => {
  const { compareList, removeFromCompare, clearCompare } = useCompare();
  const { addToCart } = useCart();

  const lowestPrice = useMemo(() => {
    if (compareList.length < 2) return null;
    const prices = compareList.map((p) => Number(p.price)).filter((n) => !Number.isNaN(n));
    return prices.length > 0 ? Math.min(...prices) : null;
  }, [compareList]);

  const specKeys = useMemo(() => {
    const keys = new Set();
    for (const product of compareList) {
      if (product?.specs && typeof product.specs === 'object') {
        for (const k of Object.keys(product.specs)) {
          keys.add(k);
        }
      }
    }
    return Array.from(keys);
  }, [compareList]);

  const handleAddToCart = (product) => {
    if (!product?.inStock) {
      toast.warn('This product is out of stock.');
      return;
    }
    addToCart(product);
    toast.success(`${product.name} added to cart!`);
  };

  return (
    <div className="compare-page">
      <div className="compare-header">
        <h1>Compare Products ({compareList.length}/4)</h1>
        <div className="compare-header-actions">
          <Link to="/shop" className="compare-btn">
            Add More Products
          </Link>
          {compareList.length > 0 && (
            <button type="button" className="compare-btn" onClick={clearCompare}>
              Clear All
            </button>
          )}
        </div>
      </div>

      {compareList.length === 0 ? (
        <div className="compare-empty">
          <p>You have not selected any products to compare yet.</p>
          <p>Click &ldquo;Compare&rdquo; on up to 4 electronics items to compare prices, warranties, and specs side by side.</p>
          <Link to="/shop" className="compare-btn primary" style={{ display: 'inline-block', marginTop: '0.75rem' }}>
            Browse Electronics
          </Link>
        </div>
      ) : (
        <div className="compare-table-wrap">
          <table className="compare-table">
            <tbody>
              <tr>
                <th>Product</th>
                {compareList.map((product) => (
                  <td key={product._id}>
                    <div className="compare-product-head">
                      <img
                        src={product.photoUrls?.[0] || '/logo192.png'}
                        alt={product.name}
                      />
                      <Link to={`/product/${product._id}`} className="compare-product-link">
                        {product.name}
                      </Link>
                      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="compare-btn primary"
                          disabled={!product.inStock}
                          onClick={() => handleAddToCart(product)}
                        >
                          Add to Cart
                        </button>
                        <button
                          type="button"
                          className="compare-btn"
                          onClick={() => removeFromCompare(product._id)}
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  </td>
                ))}
              </tr>

              <tr>
                <th>Price</th>
                {compareList.map((product) => (
                  <td key={product._id}>
                    <strong>{formatKES(product.price)}</strong>
                    {lowestPrice !== null && Number(product.price) === lowestPrice && (
                      <span className="compare-best-price">Best Price</span>
                    )}
                  </td>
                ))}
              </tr>

              <tr>
                <th>Brand</th>
                {compareList.map((product) => (
                  <td key={product._id}>{product.brand || '—'}</td>
                ))}
              </tr>

              <tr>
                <th>Availability</th>
                {compareList.map((product) => (
                  <td key={product._id}>{product.inStock ? 'In Stock' : 'Out of Stock'}</td>
                ))}
              </tr>

              <tr>
                <th>Customer Rating</th>
                {compareList.map((product) => (
                  <td key={product._id}>
                    {Number(product.reviewsCount) > 0
                      ? `★ ${Number(product.ratingAverage || 0).toFixed(1)} (${product.reviewsCount})`
                      : 'No reviews yet'}
                  </td>
                ))}
              </tr>

              <tr>
                <th>Condition</th>
                {compareList.map((product) => (
                  <td key={product._id}>{formatCondition(product.condition)}</td>
                ))}
              </tr>

              <tr>
                <th>Warranty</th>
                {compareList.map((product) => (
                  <td key={product._id}>
                    {Number(product.warrantyMonths ?? 12) > 0
                      ? `${product.warrantyMonths ?? 12} months`
                      : 'No warranty'}
                  </td>
                ))}
              </tr>

              <tr>
                <th>Installation Add-on</th>
                {compareList.map((product) => (
                  <td key={product._id}>
                    {Number(product.installationFee) > 0
                      ? `Available (+ ${formatKES(product.installationFee)})`
                      : 'Self-setup / N/A'}
                  </td>
                ))}
              </tr>

              {specKeys.map((key) => (
                <tr key={key}>
                  <th>{key}</th>
                  {compareList.map((product) => (
                    <td key={product._id}>{product.specs?.[key] || '—'}</td>
                  ))}
                </tr>
              ))}

              <tr>
                <th>What&apos;s in the Box</th>
                {compareList.map((product) => (
                  <td key={product._id}>
                    {Array.isArray(product.whatsInTheBox) && product.whatsInTheBox.length > 0
                      ? product.whatsInTheBox.join(', ')
                      : 'Standard retail package'}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export default ComparePage;
