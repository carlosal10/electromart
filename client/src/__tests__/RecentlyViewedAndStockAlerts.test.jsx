import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { vi } from 'vitest';

import ProductDetail from '../components/ProductDetail';
import RecentlyViewed from '../components/RecentlyViewed';
import { CartProvider } from '../context/CartContext';
import { CompareProvider } from '../context/CompareContext';
import { getRecentlyViewed, recordRecentlyViewed } from '../utils/recentlyViewed';

const mockJsonResponse = (data, status = 200) =>
  Promise.resolve({
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? 'OK' : 'Error',
    url: '/api/products',
    headers: {
      get: () => 'application/json',
    },
    text: () => Promise.resolve(JSON.stringify(data)),
    json: () => Promise.resolve(data),
  });

describe('Recently Viewed Products & Out-of-Stock Alerts (Slice 5B)', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
    if (global.fetch?.mockReset) global.fetch.mockReset();
  });

  afterAll(() => {
    if (originalFetch) {
      global.fetch = originalFetch;
    } else {
      delete global.fetch;
    }
  });

  it('records visited products and lets customers clear Recently Viewed history', () => {
    recordRecentlyViewed({
      _id: 'p1',
      name: 'JBL Stage2 624 Speakers',
      brand: 'JBL',
      price: 8500,
      photoUrls: ['https://res.cloudinary.com/demo/image/upload/v1/jbl.jpg'],
      inStock: true,
    });
    recordRecentlyViewed({
      _id: 'p2',
      name: 'Pioneer DMH-Z6350BT',
      brand: 'Pioneer',
      price: 45000,
      photoUrls: ['https://res.cloudinary.com/demo/image/upload/v1/pioneer.jpg'],
      inStock: true,
    });

    expect(getRecentlyViewed()).toHaveLength(2);

    render(
      <MemoryRouter>
        <RecentlyViewed excludeId="p2" />
      </MemoryRouter>
    );

    expect(screen.getByText('Recently Viewed')).toBeInTheDocument();
    expect(screen.getByText('JBL Stage2 624 Speakers')).toBeInTheDocument();
    expect(screen.queryByText('Pioneer DMH-Z6350BT')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Clear history/i }));
    expect(screen.queryByText('Recently Viewed')).not.toBeInTheDocument();
    expect(getRecentlyViewed()).toHaveLength(0);
  });

  it('displays Back-in-Stock alert form on out-of-stock ProductDetail and subscribes cleanly', async () => {
    global.fetch = vi.fn((input, init) => {
      const url = String(input);
      if (url.includes('/api/products/out-1')) {
        return mockJsonResponse({
          _id: 'out-1',
          name: 'Kenwood DDX419BT Receiver',
          brand: 'Kenwood',
          sku: 'KEN-419BT',
          price: 32000,
          inStock: false,
          stock: 0,
          description: 'Double-DIN receiver with Bluetooth.',
          photoUrls: ['https://res.cloudinary.com/demo/image/upload/v1/kenwood.jpg'],
        });
      }
      if (url.includes('/api/reviews')) {
        return mockJsonResponse({ reviews: [] });
      }
      if (url.includes('/api/stock-alerts') && init?.method === 'POST') {
        return mockJsonResponse({ message: 'Subscribed!', alert: { email: 'buyer@electromart.co.ke' } }, 201);
      }
      return mockJsonResponse({ products: [] });
    });

    render(
      <MemoryRouter initialEntries={['/product/out-1']}>
        <CartProvider>
          <CompareProvider>
            <Routes>
              <Route path="/product/:id" element={<ProductDetail />} />
            </Routes>
          </CompareProvider>
        </CartProvider>
      </MemoryRouter>
    );

    expect(await screen.findByText(/Notify Me When Back in Stock/i)).toBeInTheDocument();

    // Visiting ProductDetail also recorded the item in Recently Viewed storage
    await waitFor(() => expect(getRecentlyViewed().some((p) => p._id === 'out-1')).toBe(true));

    fireEvent.change(screen.getByLabelText('Restock alert email'), {
      target: { value: 'buyer@electromart.co.ke' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Notify Me/i }));

    expect(
      await screen.findByText(/You're on the restock list!/i)
    ).toBeInTheDocument();
  });
});
