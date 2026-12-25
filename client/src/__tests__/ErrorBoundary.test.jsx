import React from 'react';
import { render, screen } from '@testing-library/react';
import { vi } from 'vitest';
import ErrorBoundary from '../components/ErrorBoundary';

const BrokenComponent = () => {
  throw new Error('Simulated UI crash');
};

describe('ErrorBoundary resilience', () => {
  const originalFetch = global.fetch;
  let consoleErrorSpy;

  beforeEach(() => {
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
    if (global.fetch?.mockReset) global.fetch.mockReset();
  });

  afterAll(() => {
    if (originalFetch) global.fetch = originalFetch;
    else delete global.fetch;
  });

  it('catches render errors, shows fallback UI, and reports anonymized telemetry', () => {
    global.fetch = vi.fn(() => Promise.resolve({ ok: true }));

    render(
      <ErrorBoundary>
        <BrokenComponent />
      </ErrorBoundary>
    );

    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByText(/Something went wrong/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Reload Storefront/i })).toBeInTheDocument();
    expect(global.fetch).toHaveBeenCalledWith(
      expect.stringContaining('/api/ops/client-error'),
      expect.objectContaining({ method: 'POST' })
    );
  });
});
