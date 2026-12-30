import React, { useEffect, useState } from 'react';
import { toast } from 'react-toastify';
import { api } from '../utils/api';

const formatKES = (amount) =>
  `Ksh ${new Intl.NumberFormat('en-KE').format(Number(amount || 0))}`;

const INITIAL_FORM = {
  code: '',
  discountType: 'percentage',
  discountValue: '',
  minOrderAmount: '',
  maxDiscountAmount: '',
  usageLimit: '',
  expiresAt: '',
};

const AdminCoupons = () => {
  const [coupons, setCoupons] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [form, setForm] = useState(INITIAL_FORM);
  const [creating, setCreating] = useState(false);
  const [busyId, setBusyId] = useState('');

  useEffect(() => {
    let active = true;
    const loadCoupons = async () => {
      setLoading(true);
      try {
        const { data } = await api.get('/api/coupons');
        if (!active) return;
        setCoupons(Array.isArray(data?.coupons) ? data.coupons : []);
        setError('');
      } catch (err) {
        if (!active) return;
        setError(err.message || 'Failed to load promo codes');
      } finally {
        if (active) setLoading(false);
      }
    };
    loadCoupons();
    return () => {
      active = false;
    };
  }, []);

  const handleCreate = async (e) => {
    e.preventDefault();
    const code = form.code.trim().toUpperCase();
    const discountValue = Number(form.discountValue);
    if (!code || Number.isNaN(discountValue) || discountValue <= 0) {
      toast.error('Enter a promo code and a positive discount value.');
      return;
    }

    setCreating(true);
    try {
      const payload = {
        code,
        discountType: form.discountType,
        discountValue,
        minOrderAmount: form.minOrderAmount ? Number(form.minOrderAmount) : 0,
        ...(form.maxDiscountAmount ? { maxDiscountAmount: Number(form.maxDiscountAmount) } : {}),
        ...(form.usageLimit ? { usageLimit: Number(form.usageLimit) } : {}),
        ...(form.expiresAt ? { expiresAt: form.expiresAt } : {}),
      };
      const { data } = await api.post('/api/coupons', payload);
      if (data?.coupon) {
        setCoupons((prev) => [data.coupon, ...prev]);
      }
      setForm(INITIAL_FORM);
      toast.success(`Promo code ${code} created!`);
    } catch (err) {
      toast.error(err.message || 'Failed to create promo code');
    } finally {
      setCreating(false);
    }
  };

  const handleToggle = async (coupon) => {
    setBusyId(coupon._id);
    try {
      const { data } = await api.patch(`/api/coupons/${coupon._id}/toggle`, {});
      if (data?.coupon) {
        setCoupons((prev) => prev.map((c) => (c._id === coupon._id ? data.coupon : c)));
      }
      toast.success(`Promo code ${coupon.code} ${coupon.active ? 'paused' : 'activated'}`);
    } catch (err) {
      toast.error(err.message || 'Failed to update promo code');
    } finally {
      setBusyId('');
    }
  };

  const handleDelete = async (coupon) => {
    setBusyId(coupon._id);
    try {
      await api.del(`/api/coupons/${coupon._id}`);
      setCoupons((prev) => prev.filter((c) => c._id !== coupon._id));
      toast.success(`Deleted promo code ${coupon.code}`);
    } catch (err) {
      toast.error(err.message || 'Failed to delete promo code');
    } finally {
      setBusyId('');
    }
  };

  return (
    <div className="admin-section">
      <div className="admin-header">
        <h2>Promo Codes &amp; Coupons</h2>
      </div>

      <div className="admin-panel">
        <h3>Create New Promo Code</h3>
        <form onSubmit={handleCreate}>
          <div className="admin-form-grid">
            <div className="admin-field">
              <label htmlFor="coupon-code">Promo Code</label>
              <input
                id="coupon-code"
                className="admin-input"
                placeholder="e.g. KARIBU10"
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
                required
              />
            </div>
            <div className="admin-field">
              <label htmlFor="coupon-type">Discount Type</label>
              <select
                id="coupon-type"
                className="admin-select"
                value={form.discountType}
                onChange={(e) => setForm({ ...form, discountType: e.target.value })}
              >
                <option value="percentage">Percentage (%)</option>
                <option value="fixed">Fixed Amount (KES)</option>
              </select>
            </div>
            <div className="admin-field">
              <label htmlFor="coupon-value">
                {form.discountType === 'percentage' ? 'Discount (%)' : 'Discount (KES)'}
              </label>
              <input
                id="coupon-value"
                type="number"
                min="1"
                max={form.discountType === 'percentage' ? '90' : undefined}
                className="admin-input"
                placeholder={form.discountType === 'percentage' ? '10' : '1500'}
                value={form.discountValue}
                onChange={(e) => setForm({ ...form, discountValue: e.target.value })}
                required
              />
            </div>
            <div className="admin-field">
              <label htmlFor="coupon-min">Min Order (KES)</label>
              <input
                id="coupon-min"
                type="number"
                min="0"
                className="admin-input"
                placeholder="0"
                value={form.minOrderAmount}
                onChange={(e) => setForm({ ...form, minOrderAmount: e.target.value })}
              />
            </div>
            <div className="admin-field">
              <label htmlFor="coupon-max">Max Discount Cap (KES)</label>
              <input
                id="coupon-max"
                type="number"
                min="0"
                className="admin-input"
                placeholder="Optional"
                value={form.maxDiscountAmount}
                onChange={(e) => setForm({ ...form, maxDiscountAmount: e.target.value })}
              />
            </div>
            <div className="admin-field">
              <label htmlFor="coupon-limit">Usage Limit</label>
              <input
                id="coupon-limit"
                type="number"
                min="1"
                className="admin-input"
                placeholder="Unlimited"
                value={form.usageLimit}
                onChange={(e) => setForm({ ...form, usageLimit: e.target.value })}
              />
            </div>
            <div className="admin-field">
              <label htmlFor="coupon-expires">Expiry Date</label>
              <input
                id="coupon-expires"
                type="date"
                className="admin-input"
                value={form.expiresAt}
                onChange={(e) => setForm({ ...form, expiresAt: e.target.value })}
              />
            </div>
          </div>

          <div style={{ marginTop: '1rem' }}>
            <button type="submit" className="admin-btn primary" disabled={creating}>
              {creating ? 'Creating...' : 'Create Promo Code'}
            </button>
          </div>
        </form>
      </div>

      <div className="admin-panel">
        <h3>Active &amp; Past Promo Codes</h3>
        {loading ? (
          <div className="admin-state">Loading promo codes...</div>
        ) : error ? (
          <div className="admin-state error">{error}</div>
        ) : coupons.length === 0 ? (
          <div className="admin-state">No promo codes created yet.</div>
        ) : (
          <table className="admin-table">
            <thead>
              <tr>
                <th>Code</th>
                <th>Discount</th>
                <th>Min Order</th>
                <th>Redemptions</th>
                <th>Expires</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {coupons.map((coupon) => (
                <tr key={coupon._id || coupon.code}>
                  <td><strong>{coupon.code}</strong></td>
                  <td>
                    {coupon.discountType === 'percentage'
                      ? `${coupon.discountValue}% off${coupon.maxDiscountAmount ? ` (max ${formatKES(coupon.maxDiscountAmount)})` : ''}`
                      : `${formatKES(coupon.discountValue)} off`}
                  </td>
                  <td>{coupon.minOrderAmount ? formatKES(coupon.minOrderAmount) : 'None'}</td>
                  <td>
                    {coupon.usedCount ?? 0}
                    {coupon.usageLimit ? ` / ${coupon.usageLimit}` : ' / ∞'}
                  </td>
                  <td>
                    {coupon.expiresAt
                      ? new Date(coupon.expiresAt).toLocaleDateString('en-KE')
                      : 'No expiry'}
                  </td>
                  <td>
                    <span className={`admin-badge ${coupon.active ? 'in-stock' : 'out-of-stock'}`}>
                      {coupon.active ? 'Active' : 'Paused'}
                    </span>
                  </td>
                  <td>
                    <div className="admin-actions">
                      <button
                        type="button"
                        className="admin-btn"
                        disabled={busyId === coupon._id}
                        onClick={() => handleToggle(coupon)}
                      >
                        {coupon.active ? 'Pause' : 'Activate'}
                      </button>
                      <button
                        type="button"
                        className="admin-btn danger"
                        disabled={busyId === coupon._id}
                        onClick={() => handleDelete(coupon)}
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

export default AdminCoupons;
