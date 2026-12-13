import React, { useEffect, useState } from 'react';
import { toast } from 'react-toastify';
import { api } from '../utils/api';

const AdminUsers = () => {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');

  useEffect(() => {
    let active = true;
    const loadUsers = async () => {
      try {
        const { data } = await api.get('/api/admin/users');
        if (!active) return;
        setUsers(Array.isArray(data?.users) ? data.users : []);
        setError('');
      } catch (err) {
        if (!active) return;
        setError(err.message || 'Failed to load users');
      } finally {
        if (active) setLoading(false);
      }
    };
    loadUsers();
    return () => {
      active = false;
    };
  }, []);

  const handleRoleToggle = async (user) => {
    const nextRole = user.role === 'admin' ? 'user' : 'admin';
    setBusyId(user._id);
    try {
      const { data } = await api.patch(`/api/admin/users/${user._id}/role`, {
        role: nextRole,
      });
      setUsers((prev) =>
        prev.map((item) => (item._id === user._id ? data.user : item))
      );
      toast.success(`${user.name} role updated to ${nextRole}`);
    } catch (err) {
      toast.error(err.message || 'Failed to update role');
    } finally {
      setBusyId('');
    }
  };

  return (
    <div className="admin-section">
      <div className="admin-header">
        <h2>Manage Users</h2>
      </div>

      <div className="admin-panel">
        {loading ? (
          <div className="admin-state">Loading users...</div>
        ) : error ? (
          <div className="admin-state error">{error}</div>
        ) : users.length === 0 ? (
          <div className="admin-state">No registered users found.</div>
        ) : (
          <table className="admin-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Email</th>
                <th>Phone</th>
                <th>Role</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {users.map((user) => (
                <tr key={user._id}>
                  <td>{user.name}</td>
                  <td>{user.email}</td>
                  <td>{user.phone}</td>
                  <td>
                    <span className={`admin-badge ${user.role || 'user'}`}>
                      {user.role || 'user'}
                    </span>
                  </td>
                  <td>
                    <button
                      type="button"
                      className="admin-btn primary"
                      disabled={busyId === user._id}
                      onClick={() => handleRoleToggle(user)}
                    >
                      {user.role === 'admin' ? 'Demote to User' : 'Promote to Admin'}
                    </button>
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

export default AdminUsers;
