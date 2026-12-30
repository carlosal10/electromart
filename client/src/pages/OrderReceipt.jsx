import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../utils/api';
import './OrderReceipt.css';

const formatKES = (amount) =>
  `Ksh ${new Intl.NumberFormat('en-KE').format(Number(amount || 0))}`;

const formatWarrantyExpiry = (baseDate, months) => {
  const numMonths = Number(months ?? 12);
  if (!numMonths || numMonths <= 0) return 'N/A';
  const d = new Date(baseDate || Date.now());
  d.setMonth(d.getMonth() + numMonths);
  return d.toLocaleDateString('en-KE', { year: 'numeric', month: 'short', day: 'numeric' });
};

const OrderReceipt = () => {
  const { orderId } = useParams();
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const loadOrder = async () => {
      try {
        const hasAuthToken = Boolean(localStorage.getItem('token'));
        const guestToken = !hasAuthToken ? sessionStorage.getItem('guestOrderToken') : null;
        const opts = guestToken ? { headers: { Authorization: `Bearer ${guestToken}` } } : {};
        const { data } = await api.get(`/api/orders/${encodeURIComponent(orderId)}`, opts);
        if (active) {
          setOrder(data?.order || null);
          setError('');
        }
      } catch (err) {
        if (active) setError(err.message || 'Could not load order receipt.');
      } finally {
        if (active) setLoading(false);
      }
    };
    loadOrder();
    return () => {
      active = false;
    };
  }, [orderId]);

  if (loading) return <p style={{ padding: '2rem', textAlign: 'center' }}>Loading receipt...</p>;
  if (error || !order) {
    return (
      <div className="receipt-page">
        <p style={{ color: '#b91c1c' }}>{error || 'Order receipt not found.'}</p>
        <Link to="/track-order" className="receipt-btn">Track an Order</Link>
      </div>
    );
  }

  const orderDate = order.date || order.createdAt || new Date().toISOString();
  const subtotal = order.subtotal ?? order.totalCost ?? 0;
  const installationTotal = order.installationTotal ?? 0;
  const shippingFee = order.shippingFee ?? 0;
  const discountAmount = order.discountAmount ?? 0;
  const totalCost = order.totalCost ?? Math.max(0, subtotal + installationTotal + shippingFee - discountAmount);
  // Kenya 16% VAT inclusive breakdown
  const vatIncluded = Math.round((totalCost * 16) / 116);

  return (
    <div className="receipt-page">
      <div className="receipt-actions no-print">
        <Link to={localStorage.getItem('token') ? '/profile' : '/track-order'} className="receipt-btn">
          ← {localStorage.getItem('token') ? 'Back to My Orders' : 'Track Another Order'}
        </Link>
        <button
          type="button"
          className="receipt-btn primary"
          onClick={() => window.print()}
        >
          Print / Save PDF
        </button>
      </div>

      <article className="receipt-card">
        <header className="receipt-header">
          <div className="receipt-brand">
            <h1>Electromart</h1>
            <p>Official Digital Receipt &amp; Warranty Certificate</p>
            <p>Nairobi HQ, Kenya · +254 712 345 678 · support@electromart.com</p>
          </div>
          <div className="receipt-meta">
            <p><strong>Order ID:</strong> {order.orderId}</p>
            <p>
              <strong>Date:</strong>{' '}
              {new Date(orderDate).toLocaleDateString('en-KE', {
                year: 'numeric',
                month: 'short',
                day: 'numeric',
              })}
            </p>
            <p><strong>Order Status:</strong> {(order.orderStatus || 'pending').replace('_', ' ')}</p>
            <p><strong>Payment Status:</strong> {(order.paymentStatus || 'pending').replace('_', ' ')}</p>
            {order.mpesaReceiptNumber && (
              <p><strong>M-Pesa Receipt #:</strong> {order.mpesaReceiptNumber}</p>
            )}
          </div>
        </header>

        <section className="receipt-grid">
          <div>
            <h3>Customer Details</h3>
            <p>{order.customerEmail}</p>
            <p>{order.customerPhone}</p>
          </div>
          <div>
            <h3>Delivery Details</h3>
            <p>{order.deliveryAddress}</p>
            <p>Zone: {(order.shippingZone || 'pickup').replace('_', ' ')}</p>
          </div>
          <div>
            <h3>Payment Method</h3>
            <p>{order.paymentMethod === 'cod' ? 'Cash on Delivery' : 'M-Pesa STK Push'}</p>
          </div>
        </section>

        <table className="receipt-table">
          <thead>
            <tr>
              <th>Item</th>
              <th>SKU</th>
              <th>Qty</th>
              <th>Unit Price</th>
              <th>Warranty Until</th>
              <th>Line Total</th>
            </tr>
          </thead>
          <tbody>
            {(order.items || []).map((item, idx) => (
              <tr key={item.productId || idx}>
                <td>
                  {item.name}
                  {item.includeInstallation && Number(item.installationFee) > 0 && (
                    <div style={{ fontSize: '0.78rem', color: '#0369a1' }}>
                      + Professional Installation ({formatKES(item.installationFee)}/unit)
                    </div>
                  )}
                </td>
                <td>{item.sku || '—'}</td>
                <td>{item.quantity}</td>
                <td>{formatKES(item.price)}</td>
                <td>
                  {Number(item.warrantyMonths ?? 12) > 0
                    ? `${item.warrantyMonths ?? 12} mo (until ${formatWarrantyExpiry(orderDate, item.warrantyMonths ?? 12)})`
                    : 'N/A'}
                </td>
                <td>{formatKES(Number(item.price || 0) * Number(item.quantity || 1))}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="receipt-totals">
          <div className="receipt-total-row">
            <span>Subtotal</span>
            <span>{formatKES(subtotal)}</span>
          </div>
          {installationTotal > 0 && (
            <div className="receipt-total-row">
              <span>Installation Services</span>
              <span>{formatKES(installationTotal)}</span>
            </div>
          )}
          <div className="receipt-total-row">
            <span>Delivery Fee</span>
            <span>{shippingFee === 0 ? 'Free' : formatKES(shippingFee)}</span>
          </div>
          {discountAmount > 0 && (
            <div className="receipt-total-row" style={{ color: '#15803d' }}>
              <span>Promo Discount ({order.couponCode})</span>
              <span>- {formatKES(discountAmount)}</span>
            </div>
          )}
          <div className="receipt-total-row" style={{ color: '#64748b', fontSize: '0.85rem' }}>
            <span>VAT (16% inclusive)</span>
            <span>{formatKES(vatIncluded)}</span>
          </div>
          <div className="receipt-total-row grand">
            <span>Total Paid / Due</span>
            <span>{formatKES(totalCost)}</span>
          </div>
        </div>

        <section className="warranty-box">
          <h3>Electromart Digital Warranty &amp; Authenticity Guarantee</h3>
          <p style={{ margin: 0 }}>
            This certificate verifies that the electronics listed above were purchased directly from Electromart Kenya.
            Present Order ID <strong>{order.orderId}</strong>
            {order.mpesaReceiptNumber ? ` and M-Pesa Receipt ${order.mpesaReceiptNumber}` : ''} or submit a self-service claim
            from your Profile for 7-day DOA replacement or warranty servicing.
          </p>
        </section>
      </article>
    </div>
  );
};

export default OrderReceipt;
