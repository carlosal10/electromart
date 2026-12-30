import React, { useEffect, useState } from 'react';
import { toast } from 'react-toastify';
import { api } from '../utils/api';
import { downloadCsv } from '../utils/csv';

const ORDER_STATUSES = [
  'pending',
  'payment_requested',
  'paid',
  'failed',
  'cancelled',
  'fulfilled',
];

const formatKES = (amount) =>
  `Ksh ${new Intl.NumberFormat('en-KE').format(Number(amount || 0))}`;

const AdminOrders = () => {
  const [orders, setOrders] = useState([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [updatingId, setUpdatingId] = useState('');

  useEffect(() => {
    let active = true;
    const loadOrders = async () => {
      setLoading(true);
      try {
        const query = statusFilter ? `?status=${encodeURIComponent(statusFilter)}` : '';
        const { data } = await api.get(`/api/admin/orders${query}`);
        if (!active) return;
        setOrders(Array.isArray(data?.orders) ? data.orders : []);
        setError('');
      } catch (err) {
        if (!active) return;
        setError(err.message || 'Failed to load orders');
      } finally {
        if (active) setLoading(false);
      }
    };
    loadOrders();
    return () => {
      active = false;
    };
  }, [statusFilter]);

  const handleStatusChange = async (order, nextStatus) => {
    setUpdatingId(order._id);
    try {
      const { data } = await api.patch(`/api/admin/orders/${order._id}/status`, {
        orderStatus: nextStatus,
      });
      setOrders((prev) =>
        prev.map((item) => (item._id === order._id ? data.order : item))
      );
      toast.success(`Order ${order.orderId} updated to ${nextStatus}`);
    } catch (err) {
      toast.error(err.message || 'Failed to update order');
    } finally {
      setUpdatingId('');
    }
  };

  const handleExportCsv = () => {
    if (orders.length === 0) {
      toast.info('No orders available to export.');
      return;
    }
    const headers = [
      'Order ID',
      'Date',
      'Customer Email',
      'Customer Phone',
      'Delivery Address',
      'Shipping Zone',
      'Items',
      'Subtotal (KES)',
      'Shipping Fee (KES)',
      'Discount (KES)',
      'Promo Code',
      'Total (KES)',
      'Payment Method',
      'Payment Status',
      'M-Pesa Receipt',
      'Order Status',
    ];
    const rows = orders.map((o) => [
      o.orderId || '',
      o.date || o.createdAt ? new Date(o.date || o.createdAt).toISOString() : '',
      o.customerEmail || '',
      o.customerPhone || '',
      o.deliveryAddress || '',
      o.shippingZone || 'pickup',
      o.totalItems ?? (Array.isArray(o.items) ? o.items.length : 0),
      o.subtotal ?? o.totalCost ?? 0,
      o.shippingFee ?? 0,
      o.discountAmount ?? 0,
      o.couponCode || '',
      o.totalCost ?? 0,
      o.paymentMethod || 'mpesa',
      o.paymentStatus || 'pending',
      o.mpesaReceiptNumber || '',
      o.orderStatus || 'pending',
    ]);
    downloadCsv('electromart-orders.csv', headers, rows);
    toast.success(`Exported ${orders.length} orders to CSV`);
  };

  return (
    <div className="admin-section">
      <div className="admin-header">
        <h2>Manage Orders</h2>
        <div className="admin-controls">
          <label htmlFor="order-status-filter">Filter:</label>
          <select
            id="order-status-filter"
            className="admin-select"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="">All Statuses</option>
            {ORDER_STATUSES.map((status) => (
              <option key={status} value={status}>
                {status.replace('_', ' ')}
              </option>
            ))}
          </select>
          <button type="button" className="admin-btn" onClick={handleExportCsv}>
            Export Orders CSV
          </button>
        </div>
      </div>

      <div className="admin-panel">
        {loading ? (
          <div className="admin-state">Loading orders...</div>
        ) : error ? (
          <div className="admin-state error">{error}</div>
        ) : orders.length === 0 ? (
          <div className="admin-state">No orders match this filter.</div>
        ) : (
          <table className="admin-table">
            <thead>
              <tr>
                <th>Order ID</th>
                <th>Customer</th>
                <th>Phone</th>
                <th>Total</th>
                <th>Payment</th>
                <th>Order Status</th>
                <th>Receipt</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((order) => (
                <tr key={order._id || order.orderId}>
                  <td>{order.orderId}</td>
                  <td>{order.customerEmail || '—'}</td>
                  <td>{order.customerPhone || '—'}</td>
                  <td>{formatKES(order.totalCost)}</td>
                  <td>
                    <span className={`admin-badge ${order.paymentStatus || 'pending'}`}>
                      {order.paymentMethod || 'mpesa'} / {order.paymentStatus || 'pending'}
                    </span>
                  </td>
                  <td>
                    <select
                      aria-label={`Status for ${order.orderId}`}
                      className="admin-select"
                      value={order.orderStatus || 'pending'}
                      disabled={updatingId === order._id}
                      onChange={(e) => handleStatusChange(order, e.target.value)}
                    >
                      {ORDER_STATUSES.map((status) => (
                        <option key={status} value={status}>
                          {status.replace('_', ' ')}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <a
                      href={`/receipt/${encodeURIComponent(order.orderId)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="admin-btn"
                      style={{ textDecoration: 'none', display: 'inline-block' }}
                    >
                      Receipt
                    </a>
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

export default AdminOrders;
