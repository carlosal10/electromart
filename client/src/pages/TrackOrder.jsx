import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../utils/api';

const formatKES = (amount) =>
  `Ksh ${new Intl.NumberFormat('en-KE').format(Number(amount || 0))}`;

const TIMELINE_STEPS = [
  { key: 'pending', label: 'Order Placed' },
  { key: 'paid', label: 'Payment Confirmed' },
  { key: 'fulfilled', label: 'Dispatched / Delivered' },
];

const getCompletedStepIndex = (order) => {
  if (!order) return -1;
  if (order.orderStatus === 'fulfilled') return 2;
  if (order.orderStatus === 'paid' || order.paymentStatus === 'paid' || order.paymentMethod === 'cod') {
    return 1;
  }
  return 0;
};

const TrackOrder = () => {
  const [orderId, setOrderId] = useState('');
  const [contact, setContact] = useState('');
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!orderId.trim() || !contact.trim()) {
      setError('Enter both your Order ID and the email or phone number used at checkout.');
      return;
    }

    setLoading(true);
    setError('');
    try {
      const { data } = await api.post('/api/orders/track', {
        orderId: orderId.trim(),
        contact: contact.trim(),
      });
      setOrder(data?.order || null);
    } catch (err) {
      setOrder(null);
      setError(err.message || 'No matching order found.');
    } finally {
      setLoading(false);
    }
  };

  const completedIndex = getCompletedStepIndex(order);

  return (
    <div style={{ maxWidth: '760px', margin: '2rem auto 3rem', padding: '0 1rem', color: '#0f172a' }}>
      <h1 style={{ fontSize: '1.85rem', marginBottom: '0.5rem' }}>Track Your Order</h1>
      <p style={{ color: '#475569', marginBottom: '1.5rem' }}>
        Check live payment, installation, and delivery status for any Electromart order (including Guest Checkout orders).
      </p>

      <form
        onSubmit={handleSubmit}
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: '0.85rem',
          background: '#ffffff',
          border: '1px solid #e2e8f0',
          borderRadius: '10px',
          padding: '1.25rem',
          marginBottom: '1.5rem',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
          <label htmlFor="track-order-id" style={{ fontSize: '0.85rem', fontWeight: 600 }}>
            Order ID
          </label>
          <input
            id="track-order-id"
            type="text"
            placeholder="e.g. ORD-1735..."
            value={orderId}
            onChange={(e) => setOrderId(e.target.value)}
            style={{ padding: '0.55rem 0.75rem', borderRadius: '6px', border: '1px solid #cbd5e1' }}
            required
          />
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
          <label htmlFor="track-order-contact" style={{ fontSize: '0.85rem', fontWeight: 600 }}>
            Email or Phone Number
          </label>
          <input
            id="track-order-contact"
            type="text"
            placeholder="buyer@example.com or 0712345678"
            value={contact}
            onChange={(e) => setContact(e.target.value)}
            style={{ padding: '0.55rem 0.75rem', borderRadius: '6px', border: '1px solid #cbd5e1' }}
            required
          />
        </div>
        <div style={{ display: 'flex', alignItems: 'flex-end' }}>
          <button
            type="submit"
            disabled={loading}
            style={{
              width: '100%',
              padding: '0.6rem 1.2rem',
              borderRadius: '6px',
              border: 'none',
              background: '#111827',
              color: '#ffffff',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            {loading ? 'Checking...' : 'Track Order'}
          </button>
        </div>
      </form>

      {error && (
        <div
          role="alert"
          style={{
            padding: '0.9rem 1rem',
            borderRadius: '8px',
            background: '#fee2e2',
            color: '#991b1b',
            marginBottom: '1rem',
          }}
        >
          {error}
        </div>
      )}

      {order && (
        <section
          aria-label="Order Tracking Details"
          style={{
            background: '#ffffff',
            border: '1px solid #cbd5e1',
            borderRadius: '10px',
            padding: '1.5rem',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '1rem' }}>
            <div>
              <h2 style={{ margin: 0, fontSize: '1.3rem' }}>Order {order.orderId}</h2>
              <p style={{ margin: '0.25rem 0 0', color: '#475569', fontSize: '0.9rem' }}>
                Placed on {order.date ? new Date(order.date).toLocaleDateString('en-KE') : '—'} ·{' '}
                Zone: {(order.shippingZone || 'pickup').replace('_', ' ')}
              </p>
            </div>
            <div style={{ textAlign: 'right' }}>
              <span
                style={{
                  display: 'inline-block',
                  padding: '0.25rem 0.65rem',
                  borderRadius: '999px',
                  fontSize: '0.82rem',
                  fontWeight: 600,
                  background:
                    order.orderStatus === 'cancelled' || order.orderStatus === 'failed'
                      ? '#fee2e2'
                      : order.orderStatus === 'fulfilled' || order.orderStatus === 'paid'
                      ? '#dcfce7'
                      : '#fef3c7',
                  color: '#0f172a',
                  textTransform: 'capitalize',
                }}
              >
                Status: {(order.orderStatus || 'pending').replace('_', ' ')}
              </span>
              {order.mpesaReceiptNumber && (
                <p style={{ margin: '0.35rem 0 0', fontSize: '0.85rem', color: '#166534' }}>
                  <strong>M-Pesa Receipt:</strong> {order.mpesaReceiptNumber}
                </p>
              )}
            </div>
          </div>

          {order.orderStatus !== 'cancelled' && order.orderStatus !== 'failed' && (
            <ol
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, 1fr)',
                gap: '0.5rem',
                listStyle: 'none',
                padding: 0,
                margin: '1rem 0 1.5rem',
              }}
            >
              {TIMELINE_STEPS.map((step, idx) => {
                const done = idx <= completedIndex;
                return (
                  <li
                    key={step.key}
                    style={{
                      padding: '0.65rem',
                      borderRadius: '8px',
                      textAlign: 'center',
                      fontSize: '0.85rem',
                      fontWeight: 600,
                      background: done ? '#dcfce7' : '#f1f5f9',
                      color: done ? '#166534' : '#64748b',
                      border: `1px solid ${done ? '#86efac' : '#e2e8f0'}`,
                    }}
                  >
                    {done ? '✓ ' : `${idx + 1}. `}
                    {step.label}
                  </li>
                );
              })}
            </ol>
          )}

          <h3 style={{ margin: '0 0 0.6rem', fontSize: '1rem' }}>Items</h3>
          <ul style={{ listStyle: 'none', padding: 0, margin: '0 0 1rem' }}>
            {(order.items || []).map((item, idx) => (
              <li
                key={`${item.name}-${idx}`}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  padding: '0.5rem 0',
                  borderBottom: '1px solid #e2e8f0',
                  fontSize: '0.92rem',
                }}
              >
                <span>
                  {item.name} × {item.quantity}
                  {item.includeInstallation && Number(item.installationFee) > 0 && (
                    <small style={{ display: 'block', color: '#0369a1' }}>
                      + Professional Installation ({formatKES(item.installationFee)}/unit)
                    </small>
                  )}
                </span>
                <strong>{formatKES(Number(item.price || 0) * Number(item.quantity || 1))}</strong>
              </li>
            ))}
          </ul>

          <div style={{ maxWidth: '320px', marginLeft: 'auto', fontSize: '0.92rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.25rem' }}>
              <span>Subtotal</span>
              <span>{formatKES(order.subtotal)}</span>
            </div>
            {Number(order.installationTotal) > 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.25rem' }}>
                <span>Installation Services</span>
                <span>{formatKES(order.installationTotal)}</span>
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.25rem' }}>
              <span>Delivery Fee</span>
              <span>{Number(order.shippingFee) === 0 ? 'Free' : formatKES(order.shippingFee)}</span>
            </div>
            {Number(order.discountAmount) > 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.25rem', color: '#15803d' }}>
                <span>Promo Discount ({order.couponCode})</span>
                <span>- {formatKES(order.discountAmount)}</span>
              </div>
            )}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                borderTop: '2px solid #0f172a',
                paddingTop: '0.4rem',
                marginTop: '0.35rem',
                fontWeight: 700,
                fontSize: '1.05rem',
              }}
            >
              <span>Total</span>
              <span>{formatKES(order.totalCost)}</span>
            </div>
          </div>

          <div style={{ marginTop: '1.25rem', display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
            <Link
              to="/shop"
              style={{
                padding: '0.55rem 1rem',
                borderRadius: '6px',
                border: '1px solid #cbd5e1',
                textDecoration: 'none',
                color: '#0f172a',
                fontWeight: 600,
              }}
            >
              Continue Shopping
            </Link>
          </div>
        </section>
      )}
    </div>
  );
};

export default TrackOrder;
