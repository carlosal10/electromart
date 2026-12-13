import React, { useEffect, useState } from 'react';
import { api } from '../utils/api';

const formatKES = (amount) =>
  `Ksh ${new Intl.NumberFormat('en-KE').format(Number(amount || 0))}`;

const AdminOverview = () => {
  const [metrics, setMetrics] = useState(null);
  const [recentOrders, setRecentOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;

    const loadOverview = async () => {
      try {
        const { data } = await api.get('/api/admin/overview');
        if (!active) return;
        setMetrics(data?.metrics || {});
        setRecentOrders(Array.isArray(data?.recentOrders) ? data.recentOrders : []);
        setError('');
      } catch (err) {
        if (!active) return;
        setError(err.message || 'Failed to load admin overview');
      } finally {
        if (active) setLoading(false);
      }
    };

    loadOverview();
    return () => {
      active = false;
    };
  }, []);

  if (loading) return <div className="admin-state">Loading overview...</div>;
  if (error) return <div className="admin-state error">{error}</div>;

  return (
    <div className="admin-section">
      <div className="admin-header">
        <h2>Store Overview</h2>
      </div>

      <div className="admin-kpi-grid">
        <div className="admin-kpi-card">
          <div className="admin-kpi-label">Total Revenue</div>
          <div className="admin-kpi-value">{formatKES(metrics?.totalRevenue)}</div>
        </div>
        <div className="admin-kpi-card">
          <div className="admin-kpi-label">Total Orders</div>
          <div className="admin-kpi-value">{metrics?.totalOrders ?? 0}</div>
        </div>
        <div className="admin-kpi-card">
          <div className="admin-kpi-label">Pending Orders</div>
          <div className="admin-kpi-value">{metrics?.pendingOrders ?? 0}</div>
        </div>
        <div className="admin-kpi-card">
          <div className="admin-kpi-label">Products</div>
          <div className="admin-kpi-value">{metrics?.totalProducts ?? 0}</div>
        </div>
        <div className="admin-kpi-card">
          <div className="admin-kpi-label">Out of Stock</div>
          <div className="admin-kpi-value">{metrics?.outOfStockProducts ?? 0}</div>
        </div>
        <div className="admin-kpi-card">
          <div className="admin-kpi-label">Registered Users</div>
          <div className="admin-kpi-value">{metrics?.totalUsers ?? 0}</div>
        </div>
      </div>

      <div className="admin-panel">
        <h3>Recent Orders</h3>
        {recentOrders.length === 0 ? (
          <p className="admin-state">No orders yet.</p>
        ) : (
          <table className="admin-table">
            <thead>
              <tr>
                <th>Order ID</th>
                <th>Customer</th>
                <th>Items</th>
                <th>Total</th>
                <th>Payment</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {recentOrders.map((order) => (
                <tr key={order._id || order.orderId}>
                  <td>{order.orderId}</td>
                  <td>{order.customerEmail || '—'}</td>
                  <td>{order.totalItems ?? order.items?.length ?? 0}</td>
                  <td>{formatKES(order.totalCost)}</td>
                  <td>
                    <span className={`admin-badge ${order.paymentStatus || 'pending'}`}>
                      {order.paymentStatus || 'pending'}
                    </span>
                  </td>
                  <td>
                    <span className={`admin-badge ${order.orderStatus || 'pending'}`}>
                      {(order.orderStatus || 'pending').replace('_', ' ')}
                    </span>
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

export default AdminOverview;
