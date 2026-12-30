import React, { useEffect, useMemo, useState } from 'react';
import { toast } from 'react-toastify';
import { api, extractProducts } from '../utils/api';
import { downloadCsv } from '../utils/csv';

const formatKES = (amount) =>
  `Ksh ${new Intl.NumberFormat('en-KE').format(Number(amount || 0))}`;

const specsToText = (specs) => {
  if (!specs || typeof specs !== 'object') return '';
  return Object.entries(specs)
    .map(([k, v]) => `${k}: ${v}`)
    .join('\n');
};

const parseSpecsText = (text) => {
  const result = {};
  for (const line of String(text || '').split('\n')) {
    const idx = line.indexOf(':');
    if (idx <= 0) continue;
    const key = line.slice(0, idx).trim();
    const val = line.slice(idx + 1).trim();
    if (key && val) result[key] = val;
  }
  return result;
};

const buildEditForm = (product) => ({
  name: product.name || '',
  sku: product.sku || '',
  brand: product.brand || '',
  price: String(product.price ?? 0),
  stock: String(product.stock ?? 0),
  inStock: Boolean(product.inStock),
  condition: product.condition || 'new',
  warrantyMonths: String(product.warrantyMonths ?? 12),
  installationFee: String(product.installationFee ?? 0),
  isPopular: Boolean(product.isPopular),
  seasonalOffer: Boolean(product.seasonalOffer),
  bestChoice: Boolean(product.bestChoice),
  description: product.description || '',
  features: product.features || '',
  whatsInTheBoxText: Array.isArray(product.whatsInTheBox) ? product.whatsInTheBox.join('\n') : '',
  specsText: specsToText(product.specs),
  photoUrlsText: Array.isArray(product.photoUrls) ? product.photoUrls.join('\n') : '',
});

const AdminProducts = () => {
  const [products, setProducts] = useState([]);
  const [stockAlerts, setStockAlerts] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');
  const [editingProduct, setEditingProduct] = useState(null);
  const [editForm, setEditForm] = useState(null);
  const [savingEdit, setSavingEdit] = useState(false);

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

  useEffect(() => {
    let active = true;
    api
      .get('/api/stock-alerts')
      .then(({ data }) => {
        if (active && Array.isArray(data?.alerts)) {
          setStockAlerts(data.alerts);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const demandByProduct = useMemo(() => {
    const map = new Map();
    for (const alert of stockAlerts) {
      const key = String(alert.product || alert.productName || '');
      if (!key) continue;
      const existing = map.get(key) || {
        productId: alert.product,
        productName: alert.productName || 'Product',
        count: 0,
      };
      existing.count += 1;
      map.set(key, existing);
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }, [stockAlerts]);

  const openEditModal = (product) => {
    setEditingProduct(product);
    setEditForm(buildEditForm(product));
  };

  const closeEditModal = () => {
    setEditingProduct(null);
    setEditForm(null);
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editingProduct || !editForm) return;

    const numericPrice = Number(editForm.price);
    const numericStock = Number(editForm.stock);
    if (!editForm.name.trim() || Number.isNaN(numericPrice) || numericPrice < 0) {
      toast.error('Enter a valid product name and non-negative price.');
      return;
    }

    setSavingEdit(true);
    try {
      const payload = {
        name: editForm.name.trim(),
        sku: editForm.sku.trim(),
        brand: editForm.brand.trim(),
        price: numericPrice,
        stock: Number.isNaN(numericStock) ? 0 : Math.max(0, Math.floor(numericStock)),
        inStock: Boolean(editForm.inStock),
        condition: editForm.condition,
        warrantyMonths: Math.max(0, Number(editForm.warrantyMonths) || 0),
        installationFee: Math.max(0, Number(editForm.installationFee) || 0),
        isPopular: Boolean(editForm.isPopular),
        seasonalOffer: Boolean(editForm.seasonalOffer),
        bestChoice: Boolean(editForm.bestChoice),
        description: editForm.description.trim(),
        features: editForm.features.trim(),
        whatsInTheBox: editForm.whatsInTheBoxText
          .split('\n')
          .map((item) => item.trim())
          .filter(Boolean),
        specs: parseSpecsText(editForm.specsText),
        ...(editForm.photoUrlsText.trim()
          ? {
              photoUrls: editForm.photoUrlsText
                .split(/[\n,]/)
                .map((u) => u.trim())
                .filter(Boolean),
            }
          : {}),
      };

      const wasOutOfStock = !editingProduct.inStock || (editingProduct.stock ?? 0) <= 0;
      const { data } = await api.put(`/api/products/${editingProduct._id}`, payload);
      const updated = data?.product || { ...editingProduct, ...payload };

      setProducts((prev) => prev.map((p) => (p._id === editingProduct._id ? updated : p)));
      if (wasOutOfStock && updated.inStock && (updated.stock ?? 1) > 0) {
        setStockAlerts((prev) =>
          prev.filter((a) => String(a.product) !== String(editingProduct._id))
        );
        toast.success(`Updated ${updated.name} — waiting restock subscribers notified!`);
      } else {
        toast.success(`Saved changes to ${updated.name}`);
      }
      closeEditModal();
    } catch (err) {
      toast.error(err.message || 'Failed to update product');
    } finally {
      setSavingEdit(false);
    }
  };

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

  const handleExportCsv = () => {
    if (products.length === 0) {
      toast.info('No products available to export.');
      return;
    }
    const headers = [
      'Product ID',
      'SKU',
      'Name',
      'Category',
      'Subcategory',
      'Brand',
      'Condition',
      'Price (KES)',
      'Stock',
      'In Stock',
      'Warranty (Months)',
      'Rating',
      'Reviews',
    ];
    const rows = products.map((p) => [
      p._id,
      p.sku || '',
      p.name || '',
      p.mainCategory || '',
      p.subcategory || '',
      p.brand || '',
      p.condition || 'new',
      p.price ?? 0,
      p.stock ?? 0,
      p.inStock ? 'Yes' : 'No',
      p.warrantyMonths ?? 12,
      p.ratingAverage ?? 0,
      p.reviewsCount ?? 0,
    ]);
    downloadCsv('electromart-inventory.csv', headers, rows);
    toast.success(`Exported ${products.length} products to CSV`);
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
          <button type="button" className="admin-btn" onClick={handleExportCsv}>
            Export Inventory CSV
          </button>
        </div>
      </div>

      {demandByProduct.length > 0 && (
        <section className="admin-alert-banner" aria-label="Customer Restock Demand">
          <h3>Customer Back-in-Stock Requests ({stockAlerts.length} waiting)</h3>
          <div className="admin-alert-list">
            {demandByProduct.map((entry) => {
              const matchedProduct = products.find(
                (p) => String(p._id) === String(entry.productId)
              );
              return (
                <div key={String(entry.productId || entry.productName)} className="admin-alert-chip">
                  <span>
                    <strong>{entry.productName}</strong> ({entry.count} waiting)
                  </span>
                  {matchedProduct && (
                    <button
                      type="button"
                      className="admin-btn primary"
                      onClick={() => openEditModal(matchedProduct)}
                    >
                      Restock
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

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
                  <td>
                    <div>{product.name}</div>
                    {product.sku && (
                      <small style={{ color: '#64748b' }}>SKU: {product.sku}</small>
                    )}
                  </td>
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
                        className="admin-btn primary"
                        disabled={busyId === product._id}
                        onClick={() => openEditModal(product)}
                      >
                        Edit
                      </button>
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

      {editingProduct && editForm && (
        <div className="admin-modal-backdrop" role="presentation">
          <div className="admin-modal" role="dialog" aria-modal="true" aria-label="Edit Product">
            <div className="admin-modal-header">
              <h3>Edit Product</h3>
              <button type="button" className="admin-btn" onClick={closeEditModal}>
                Close
              </button>
            </div>

            <form onSubmit={handleSaveEdit}>
              <div className="admin-form-grid">
                <div className="admin-field">
                  <label htmlFor="edit-prod-name">Product Name</label>
                  <input
                    id="edit-prod-name"
                    className="admin-input"
                    value={editForm.name}
                    onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                    required
                  />
                </div>
                <div className="admin-field">
                  <label htmlFor="edit-prod-sku">SKU</label>
                  <input
                    id="edit-prod-sku"
                    className="admin-input"
                    value={editForm.sku}
                    onChange={(e) => setEditForm({ ...editForm, sku: e.target.value })}
                  />
                </div>
                <div className="admin-field">
                  <label htmlFor="edit-prod-brand">Brand</label>
                  <input
                    id="edit-prod-brand"
                    className="admin-input"
                    value={editForm.brand}
                    onChange={(e) => setEditForm({ ...editForm, brand: e.target.value })}
                  />
                </div>
                <div className="admin-field">
                  <label htmlFor="edit-prod-price">Price (KES)</label>
                  <input
                    id="edit-prod-price"
                    type="number"
                    min="0"
                    className="admin-input"
                    value={editForm.price}
                    onChange={(e) => setEditForm({ ...editForm, price: e.target.value })}
                    required
                  />
                </div>
                <div className="admin-field">
                  <label htmlFor="edit-prod-stock">Stock Quantity</label>
                  <input
                    id="edit-prod-stock"
                    type="number"
                    min="0"
                    className="admin-input"
                    value={editForm.stock}
                    onChange={(e) => setEditForm({ ...editForm, stock: e.target.value })}
                    required
                  />
                </div>
                <div className="admin-field">
                  <label htmlFor="edit-prod-condition">Condition</label>
                  <select
                    id="edit-prod-condition"
                    className="admin-select"
                    value={editForm.condition}
                    onChange={(e) => setEditForm({ ...editForm, condition: e.target.value })}
                  >
                    <option value="new">Brand New</option>
                    <option value="refurbished">Certified Refurbished</option>
                    <option value="open-box">Open Box</option>
                  </select>
                </div>
                <div className="admin-field">
                  <label htmlFor="edit-prod-warranty">Warranty (Months)</label>
                  <input
                    id="edit-prod-warranty"
                    type="number"
                    min="0"
                    className="admin-input"
                    value={editForm.warrantyMonths}
                    onChange={(e) => setEditForm({ ...editForm, warrantyMonths: e.target.value })}
                  />
                </div>
                <div className="admin-field">
                  <label htmlFor="edit-prod-install">Installation Fee (KES)</label>
                  <input
                    id="edit-prod-install"
                    type="number"
                    min="0"
                    className="admin-input"
                    value={editForm.installationFee}
                    onChange={(e) => setEditForm({ ...editForm, installationFee: e.target.value })}
                  />
                </div>

                <div className="admin-field full">
                  <div className="admin-checkbox-row">
                    <label>
                      <input
                        type="checkbox"
                        checked={editForm.inStock}
                        onChange={(e) => setEditForm({ ...editForm, inStock: e.target.checked })}
                      />
                      In Stock
                    </label>
                    <label>
                      <input
                        type="checkbox"
                        checked={editForm.isPopular}
                        onChange={(e) => setEditForm({ ...editForm, isPopular: e.target.checked })}
                      />
                      Popular
                    </label>
                    <label>
                      <input
                        type="checkbox"
                        checked={editForm.seasonalOffer}
                        onChange={(e) => setEditForm({ ...editForm, seasonalOffer: e.target.checked })}
                      />
                      Seasonal Offer
                    </label>
                    <label>
                      <input
                        type="checkbox"
                        checked={editForm.bestChoice}
                        onChange={(e) => setEditForm({ ...editForm, bestChoice: e.target.checked })}
                      />
                      Best Choice
                    </label>
                  </div>
                </div>

                <div className="admin-field full">
                  <label htmlFor="edit-prod-desc">Description</label>
                  <textarea
                    id="edit-prod-desc"
                    value={editForm.description}
                    onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
                  />
                </div>
                <div className="admin-field full">
                  <label htmlFor="edit-prod-features">Key Highlights (one per line)</label>
                  <textarea
                    id="edit-prod-features"
                    value={editForm.features}
                    onChange={(e) => setEditForm({ ...editForm, features: e.target.value })}
                  />
                </div>
                <div className="admin-field">
                  <label htmlFor="edit-prod-box">What&apos;s in the Box (one per line)</label>
                  <textarea
                    id="edit-prod-box"
                    value={editForm.whatsInTheBoxText}
                    onChange={(e) => setEditForm({ ...editForm, whatsInTheBoxText: e.target.value })}
                  />
                </div>
                <div className="admin-field">
                  <label htmlFor="edit-prod-specs">Specs (Key: Value per line)</label>
                  <textarea
                    id="edit-prod-specs"
                    value={editForm.specsText}
                    onChange={(e) => setEditForm({ ...editForm, specsText: e.target.value })}
                  />
                </div>
                <div className="admin-field full">
                  <label htmlFor="edit-prod-images">Product Image URLs (one per line)</label>
                  <textarea
                    id="edit-prod-images"
                    placeholder="https://... or /uploads/DMH-Z6350BT.jpg"
                    value={editForm.photoUrlsText}
                    onChange={(e) => setEditForm({ ...editForm, photoUrlsText: e.target.value })}
                  />
                </div>
              </div>

              <div className="admin-modal-footer">
                <button type="button" className="admin-btn" onClick={closeEditModal}>
                  Cancel
                </button>
                <button type="submit" className="admin-btn primary" disabled={savingEdit}>
                  {savingEdit ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminProducts;
