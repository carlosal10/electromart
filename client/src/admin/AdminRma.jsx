import React, { useEffect, useState } from 'react';
import { toast } from 'react-toastify';
import { api } from '../utils/api';

const CLAIM_STATUSES = ['submitted', 'under_review', 'approved', 'rejected', 'resolved'];

const AdminRma = () => {
  const [claims, setClaims] = useState([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');

  useEffect(() => {
    let active = true;
    const loadClaims = async () => {
      setLoading(true);
      try {
        const query = statusFilter ? `?status=${encodeURIComponent(statusFilter)}` : '';
        const { data } = await api.get(`/api/rma${query}`);
        if (!active) return;
        setClaims(Array.isArray(data?.claims) ? data.claims : []);
        setError('');
      } catch (err) {
        if (!active) return;
        setError(err.message || 'Failed to load returns & warranty claims');
      } finally {
        if (active) setLoading(false);
      }
    };
    loadClaims();
    return () => {
      active = false;
    };
  }, [statusFilter]);

  const handleStatusChange = async (claim, nextStatus) => {
    setBusyId(claim._id);
    try {
      const { data } = await api.patch(`/api/rma/${claim._id}`, { status: nextStatus });
      setClaims((prev) => prev.map((c) => (c._id === claim._id ? data.claim : c)));
      toast.success(`Claim ${claim.claimNumber} updated to ${nextStatus}`);
    } catch (err) {
      toast.error(err.message || 'Failed to update claim');
    } finally {
      setBusyId('');
    }
  };

  return (
    <div className="admin-section">
      <div className="admin-header">
        <h2>Returns &amp; Warranty Claims</h2>
        <div className="admin-controls">
          <label htmlFor="rma-status-filter">Filter:</label>
          <select
            id="rma-status-filter"
            className="admin-select"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="">All Claims</option>
            {CLAIM_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s.replace('_', ' ')}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="admin-panel">
        {loading ? (
          <div className="admin-state">Loading claims...</div>
        ) : error ? (
          <div className="admin-state error">{error}</div>
        ) : claims.length === 0 ? (
          <div className="admin-state">No return or warranty claims found.</div>
        ) : (
          <table className="admin-table">
            <thead>
              <tr>
                <th>Claim #</th>
                <th>Order ID</th>
                <th>Customer</th>
                <th>Item &amp; Type</th>
                <th>Reason</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {claims.map((claim) => (
                <tr key={claim._id || claim.claimNumber}>
                  <td><strong>{claim.claimNumber}</strong></td>
                  <td>{claim.orderId}</td>
                  <td>{claim.user?.name || claim.user?.email || '—'}</td>
                  <td>
                    <div>{claim.productName}</div>
                    <small style={{ color: '#64748b' }}>
                      {(claim.claimType || '').replace('_', ' ')}
                    </small>
                  </td>
                  <td style={{ maxWidth: '260px' }}>{claim.reason}</td>
                  <td>
                    <select
                      aria-label={`Status for ${claim.claimNumber}`}
                      className="admin-select"
                      value={claim.status || 'submitted'}
                      disabled={busyId === claim._id}
                      onChange={(e) => handleStatusChange(claim, e.target.value)}
                    >
                      {CLAIM_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {s.replace('_', ' ')}
                        </option>
                      ))}
                    </select>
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

export default AdminRma;
