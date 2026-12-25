import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'react-toastify';
import { api } from '../utils/api';

const formatKES = (amount) =>
  `Ksh ${new Intl.NumberFormat('en-KE').format(Number(amount || 0))}`;

const Profile = () => {
  const [form, setForm] = useState({ name: '', phone: '', address: '' });
  const [orders, setOrders] = useState([]);
  const [claims, setClaims] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Inline RMA claim form state
  const [activeClaimOrder, setActiveClaimOrder] = useState(null);
  const [claimForm, setClaimForm] = useState({
    productName: '',
    productId: '',
    claimType: 'warranty',
    reason: '',
  });
  const [submittingClaim, setSubmittingClaim] = useState(false);

  const isLoggedIn = !!localStorage.getItem('token');

  useEffect(() => {
    if (!isLoggedIn) {
      setLoading(false);
      return undefined;
    }

    let active = true;
    const loadAccount = async () => {
      try {
        const [profileRes, ordersRes, claimsRes] = await Promise.all([
          api.get('/api/profile'),
          api.get('/api/orders/my-orders').catch(() => ({ data: [] })),
          api.get('/api/rma/my-claims').catch(() => ({ data: { claims: [] } })),
        ]);
        if (!active) return;

        const profile = profileRes?.data || {};
        setForm({
          name: profile.name || '',
          phone: profile.phone || '',
          address: profile.address || '',
        });
        setOrders(Array.isArray(ordersRes?.data) ? ordersRes.data : []);
        setClaims(Array.isArray(claimsRes?.data?.claims) ? claimsRes.data.claims : []);
      } catch (err) {
        if (active) {
          console.error('Failed to load profile', err);
          toast.error('Failed to load your profile.');
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    loadAccount();
    return () => {
      active = false;
    };
  }, [isLoggedIn]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.put('/api/profile', form);
      toast.success('Profile updated successfully');
    } catch (err) {
      console.error('Failed to update profile', err);
      toast.error(err.message || 'Failed to update profile');
    } finally {
      setSaving(false);
    }
  };

  const openClaimForm = (order) => {
    const firstItem = order.items?.[0];
    setActiveClaimOrder(order);
    setClaimForm({
      productName: firstItem?.name || '',
      productId: firstItem?.productId || '',
      claimType: 'warranty',
      reason: '',
    });
  };

  const handleClaimSubmit = async (e) => {
    e.preventDefault();
    if (!activeClaimOrder) return;
    if (!claimForm.productName.trim() || !claimForm.reason.trim()) {
      toast.warn('Select an item and describe the issue.');
      return;
    }

    setSubmittingClaim(true);
    try {
      const { data } = await api.post('/api/rma', {
        orderId: activeClaimOrder.orderId,
        productId: claimForm.productId || undefined,
        productName: claimForm.productName.trim(),
        claimType: claimForm.claimType,
        reason: claimForm.reason.trim(),
      });
      if (data?.claim) {
        setClaims((prev) => [data.claim, ...prev]);
      }
      setActiveClaimOrder(null);
      toast.success(`Claim ${data?.claim?.claimNumber || ''} submitted!`);
    } catch (err) {
      toast.error(err.message || 'Failed to submit claim');
    } finally {
      setSubmittingClaim(false);
    }
  };

  if (!isLoggedIn) {
    return <p style={{ padding: '1rem' }}>Please log in to view your profile.</p>;
  }
  if (loading) return <p style={{ padding: '1rem' }}>Loading profile...</p>;

  return (
    <div className="profile-page" style={{ padding: '1.5rem', maxWidth: '900px', margin: '0 auto' }}>
      <h2>My Profile</h2>
      <form
        onSubmit={handleSubmit}
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '0.75rem',
          maxWidth: '420px',
          marginBottom: '2.5rem',
        }}
      >
        <label>
          Name:
          <input name="name" value={form.name} onChange={handleChange} placeholder="Your name" />
        </label>
        <label>
          Phone:
          <input name="phone" value={form.phone} onChange={handleChange} placeholder="Your phone number" />
        </label>
        <label>
          Address:
          <input name="address" value={form.address} onChange={handleChange} placeholder="Your address" />
        </label>
        <button type="submit" disabled={saving}>
          {saving ? 'Saving...' : 'Save Changes'}
        </button>
      </form>

      <section style={{ marginBottom: '2.5rem' }}>
        <h3>Order History</h3>
        {orders.length === 0 ? (
          <p style={{ color: '#64748b' }}>You have not placed any orders yet.</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {orders.map((order) => (
              <div
                key={order._id || order.orderId}
                style={{
                  border: '1px solid #e2e8f0',
                  borderRadius: '8px',
                  padding: '1rem',
                  background: '#fff',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
                  <strong>Order {order.orderId}</strong>
                  <span>
                    Status: <strong>{(order.orderStatus || 'pending').replace('_', ' ')}</strong>
                    {' · '}
                    Payment: <strong>{(order.paymentStatus || 'pending').replace('_', ' ')}</strong>
                  </span>
                </div>
                <p style={{ margin: '0.5rem 0' }}>
                  Total: <strong>{formatKES(order.totalCost)}</strong> ({order.totalItems ?? order.items?.length ?? 0} items)
                  {order.mpesaReceiptNumber ? ` · M-Pesa Receipt: ${order.mpesaReceiptNumber}` : ''}
                </p>
                {Array.isArray(order.items) && order.items.length > 0 && (
                  <ul style={{ margin: '0.5rem 0 0', paddingLeft: '1.25rem' }}>
                    {order.items.map((item, idx) => (
                      <li key={item.productId || idx}>
                        {item.name} × {item.quantity} ({formatKES(item.price)})
                      </li>
                    ))}
                  </ul>
                )}

                <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', marginTop: '0.85rem' }}>
                  <Link
                    to={`/receipt/${encodeURIComponent(order.orderId)}`}
                    style={{
                      padding: '0.4rem 0.75rem',
                      borderRadius: '6px',
                      background: '#0f172a',
                      color: '#fff',
                      textDecoration: 'none',
                      fontSize: '0.85rem',
                      fontWeight: 600,
                    }}
                  >
                    Receipt &amp; Warranty Card
                  </Link>
                  {!['cancelled', 'failed'].includes(order.orderStatus) && (
                    <button
                      type="button"
                      onClick={() => openClaimForm(order)}
                      style={{
                        padding: '0.4rem 0.75rem',
                        borderRadius: '6px',
                        border: '1px solid #cbd5e1',
                        background: '#f8fafc',
                        cursor: 'pointer',
                        fontSize: '0.85rem',
                        fontWeight: 600,
                      }}
                    >
                      Request Return / Warranty
                    </button>
                  )}
                </div>

                {activeClaimOrder?.orderId === order.orderId && (
                  <form
                    onSubmit={handleClaimSubmit}
                    style={{
                      marginTop: '1rem',
                      padding: '0.9rem',
                      background: '#f8fafc',
                      borderRadius: '8px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.6rem',
                    }}
                  >
                    <strong>Submit Return or Warranty Claim for {order.orderId}</strong>
                    <label>
                      Item:
                      <select
                        value={claimForm.productName}
                        onChange={(e) => {
                          const found = order.items?.find((it) => it.name === e.target.value);
                          setClaimForm((prev) => ({
                            ...prev,
                            productName: e.target.value,
                            productId: found?.productId || '',
                          }));
                        }}
                        style={{ marginLeft: '0.5rem' }}
                      >
                        {(order.items || []).map((item, idx) => (
                          <option key={item.productId || idx} value={item.name}>
                            {item.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Claim Type:
                      <select
                        value={claimForm.claimType}
                        onChange={(e) => setClaimForm((prev) => ({ ...prev, claimType: e.target.value }))}
                        style={{ marginLeft: '0.5rem' }}
                      >
                        <option value="warranty">Warranty Repair / Claim</option>
                        <option value="doa_replacement">7-Day Defective Replacement</option>
                        <option value="return">Standard Return</option>
                      </select>
                    </label>
                    <textarea
                      aria-label="Claim reason"
                      rows={3}
                      placeholder="Describe the fault or return reason..."
                      value={claimForm.reason}
                      onChange={(e) => setClaimForm((prev) => ({ ...prev, reason: e.target.value }))}
                      required
                    />
                    <div style={{ display: 'flex', gap: '0.5rem' }}>
                      <button type="submit" disabled={submittingClaim}>
                        {submittingClaim ? 'Submitting...' : 'Submit Claim'}
                      </button>
                      <button type="button" onClick={() => setActiveClaimOrder(null)}>
                        Cancel
                      </button>
                    </div>
                  </form>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      <section>
        <h3>Returns &amp; Warranty Claims</h3>
        {claims.length === 0 ? (
          <p style={{ color: '#64748b' }}>You have no active return or warranty claims.</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            {claims.map((claim) => (
              <div
                key={claim._id || claim.claimNumber}
                style={{
                  border: '1px solid #e2e8f0',
                  borderRadius: '8px',
                  padding: '0.9rem 1rem',
                  background: '#fff',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
                  <strong>
                    {claim.claimNumber} — {claim.productName}
                  </strong>
                  <span style={{ fontWeight: 600, textTransform: 'capitalize' }}>
                    {(claim.status || 'submitted').replace('_', ' ')}
                  </span>
                </div>
                <p style={{ margin: '0.4rem 0 0', fontSize: '0.9rem', color: '#475569' }}>
                  Order: {claim.orderId} · Type: {(claim.claimType || '').replace('_', ' ')}
                </p>
                <p style={{ margin: '0.35rem 0 0' }}>{claim.reason}</p>
                {claim.adminNotes && (
                  <p style={{ margin: '0.4rem 0 0', color: '#0369a1', fontSize: '0.9rem' }}>
                    <strong>Support Note:</strong> {claim.adminNotes}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};

export default Profile;
