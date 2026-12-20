import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'react-toastify';
import { api } from '../utils/api';
import './auth.css';

const ForgotPassword = () => {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [submittedMessage, setSubmittedMessage] = useState('');
  const [devResetToken, setDevResetToken] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!email.trim()) {
      toast.warn('Please enter your account email.');
      return;
    }

    setLoading(true);
    try {
      const { data } = await api.post('/api/auth/forgot-password', { email: email.trim() });
      setSubmittedMessage(
        data?.message || 'If an account exists for that email, reset instructions have been issued.'
      );
      if (data?.resetToken) {
        setDevResetToken(data.resetToken);
      }
      toast.success('Reset request processed.');
    } catch (err) {
      toast.error(err.message || 'Could not process request.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page">
      <h2>Forgot Password</h2>
      <form onSubmit={handleSubmit} className="auth-form" noValidate>
        <input
          name="email"
          type="email"
          placeholder="Account Email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          autoComplete="email"
          required
        />
        <button type="submit" disabled={loading}>
          {loading ? 'Sending...' : 'Request Reset'}
        </button>
      </form>

      {submittedMessage && (
        <div style={{ marginTop: '1rem', textAlign: 'center' }}>
          <p>{submittedMessage}</p>
          {devResetToken && (
            <p>
              Dev reset link:{' '}
              <Link to={`/reset-password?token=${encodeURIComponent(devResetToken)}`}>
                Reset Password Now
              </Link>
            </p>
          )}
        </div>
      )}

      <p style={{ marginTop: '1rem', textAlign: 'center' }}>
        <Link to="/login">Back to Login</Link>
      </p>
    </div>
  );
};

export default ForgotPassword;
