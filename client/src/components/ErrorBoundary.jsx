import React from 'react';
import { apiUrl } from '../utils/api';

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, info) {
    try {
      const payload = {
        message: error?.message || 'Unexpected render error',
        stack: info?.componentStack || error?.stack || '',
        route: typeof window !== 'undefined' ? window.location.pathname : '',
      };
      if (typeof fetch === 'function') {
        fetch(apiUrl('/api/ops/client-error'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }).catch(() => {});
      }
    } catch {
      // Never throw inside error reporting
    }
  }

  handleReload = () => {
    this.setState({ hasError: false });
    if (typeof window !== 'undefined') {
      window.location.href = '/';
    }
  };

  render() {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          style={{
            maxWidth: '520px',
            margin: '4rem auto',
            padding: '2rem',
            textAlign: 'center',
            background: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: '10px',
            color: '#0f172a',
          }}
        >
          <h2 style={{ marginTop: 0, color: '#dc2626' }}>Something went wrong</h2>
          <p style={{ color: '#475569' }}>
            An unexpected display error occurred. Our team has been notified. Please reload to continue shopping.
          </p>
          <button
            type="button"
            onClick={this.handleReload}
            style={{
              marginTop: '0.75rem',
              padding: '0.65rem 1.25rem',
              borderRadius: '6px',
              border: 'none',
              background: '#111827',
              color: '#ffffff',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Reload Storefront
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
