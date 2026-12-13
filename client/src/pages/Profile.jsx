import React, { useEffect, useState } from 'react';
import { toast } from 'react-toastify';
import { api } from '../utils/api';

const formatKES = (amount) =>
  `Ksh ${new Intl.NumberFormat('en-KE').format(Number(amount || 0))}`;

const Profile = () => {
  const [form, setForm] = useState({ name: '', phone: '', address: '' });
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const isLoggedIn = !!localStorage.getItem('token');

  useEffect(() => {
    if (!isLoggedIn) {
      setLoading(false);
      return undefined;
    }

    let active = true;
    const loadAccount = async () => {
      try {
        const [profileRes, ordersRes] = await Promise.all([
          api.get('/api/profile'),
          api.get('/api/orders/my-orders').catch(() => ({ data: [] })),
        ]);
        if (!active) return;

        const profile = profileRes?.data || {};
        setForm({
          name: profile.name || '',
          phone: profile.phone || '',
          address: profile.address || '',
        });
        setOrders(Array.isArray(ordersRes?.data) ? ordersRes.data : []);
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

      <section>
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
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};

export default Profile;
