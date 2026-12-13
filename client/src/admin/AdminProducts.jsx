import React, { useEffect, useState } from 'react';
import { toast } from 'react-toastify';
import { api, extractProducts } from '../utils/api';

const formatKES = (amount) =>
  `Ksh ${new Intl.NumberFormat('en-KE').format(Number(amount || 0))}`;

const AdminProducts = () => {
  const [products, setProducts] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');

  useEffect(() => {
    let active = true;
    const loadProducts = async () => {
      setLoading(true);
      try {
        const params = new URLSearchParams({ limit: '100' });
        if (search.trim()) params.set('search', search.trim());
        const { data } = await api.get(`/api/products?${params.toString()}`);
        if (!active) return;
        setProducts(extractProducts(data));
        setError('');
      } catch (err) {
        if (!active) return;
        setError(err.message || 'Failed to load products');
      } finally {
        if (active) setLoading(false);
      }
    };

    loadProducts();
    return () => {
      active = false;
    };
  }, [search]);

  const handleToggleStock = async (product) => {
    setBusyId(product._id);
    try {
      const nextInStock = !product.inStock;
      const { data } = await api.put(`/api/products/${product._id}`, {
        inStock: nextInStock,
      });
      setProducts((prev) =>
        prev.map((p) => (p._id === product._id ? data.product : p))
      );
      toast.success(`${product.name} marked ${nextInStock ? 'In Stock' : 'Out of Stock'}`);
    } catch (err) {
      toast.error(err.message || 'Failed to update product');
    } finally {
      setBusyId('');
    }
  };

  const handleDelete = async (product) => {
    setBusyId(product._id);
    try {
      await api.del(`/api/products/${product._id}`);
      setProducts((prev) => prev.filter((p) => p._id !== product._id));
      toast.success(`Deleted ${product.name}`);
    } catch (err) {
      toast.error(err.message || 'Failed to delete product');
    } finally {
      setBusyId('');
    }
  };

  return (
    <div className="admin-section">
      <div className="admin-header">
        <h2>Manage Products</h2>
        <div className="admin-controls">
          <input
            type="search"
            className="admin-input"
            placeholder="Search products..."
            aria-label="Search products"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      <div className="admin-panel">
        {loading ? (
          <div className="admin-state">Loading products...</div>
        ) : error ? (
          <div className="admin-state error">{error}</div>
        ) : products.length === 0 ? (
          <div className="admin-state">No products found.</div>
        ) : (
          <table className="admin-table">
            <thead>
              <tr>
                <th>Product</th>
                <th>Category</th>
                <th>Brand</th>
                <th>Price</th>
                <th>Stock</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {products.map((product) => (
                <tr key={product._id}>
                  <td>{product.name}</td>
                  <td>{product.mainCategory} / {product.subcategory}</td>
                  <td>{product.brand}</td>
                  <td>{formatKES(product.price)}</td>
                  <td>{product.stock ?? 0}</td>
                  <td>
                    <span className={`admin-badge ${product.inStock ? 'in-stock' : 'out-of-stock'}`}>
                      {product.inStock ? 'In Stock' : 'Out of Stock'}
                    </span>
                  </td>
                  <td>
                    <div className="admin-actions">
                      <button
                        type="button"
                        className="admin-btn"
                        disabled={busyId === product._id}
                        onClick={() => handleToggleStock(product)}
                      >
                        {product.inStock ? 'Mark Out' : 'Mark In'}
                      </button>
                      <button
                        type="button"
                        className="admin-btn danger"
                        disabled={busyId === product._id}
                        onClick={() => handleDelete(product)}
                      >
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};

export default AdminProducts;
