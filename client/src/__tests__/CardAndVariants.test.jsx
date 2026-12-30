import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { vi } from 'vitest';

import ProductDetail from '../components/ProductDetail';
import CartPage from '../pages/CartPage';
import { CartProvider } from '../context/CartContext';
import { CompareProvider } from '../context/CompareContext';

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

describe('Product Variant Picker & Paystack Card Checkout UI (Phase 2C)', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    if (global.fetch?.mockReset) global.fetch.mockReset();
  });

  afterAll(() => {
    if (originalFetch) global.fetch = originalFetch;
    else delete global.fetch;
  });

  it('switches price and SKU live when a shopper selects a product variant on ProductDetail', async () => {
    global.fetch = vi.fn((input) => {
      const url = String(input);
      if (url.includes('/api/products/var-1')) {
        return mockJsonResponse({
          _id: 'var-1',
          name: 'Samsung Galaxy S25',
          brand: 'Samsung',
          sku: 'SAM-S25-128',
          price: 115000,
          inStock: true,
          stock: 10,
          description: 'Flagship smartphone',
          photoUrls: ['https://cdn.example.com/s25.jpg'],
          variants: [
            { label: '128GB / Black', sku: 'SAM-S25-128', price: 115000, stock: 6 },
            { label: '256GB / Titanium', sku: 'SAM-S25-256', price: 132000, stock: 4 },
          ],
        });
      }
      if (url.includes('/api/reviews')) return mockJsonResponse({ reviews: [] });
      return mockJsonResponse({ products: [] });
    });

    render(
      <MemoryRouter initialEntries={['/product/var-1']}>
        <CartProvider>
          <CompareProvider>
            <Routes>
              <Route path="/product/:id" element={<ProductDetail />} />
            </Routes>
          </CompareProvider>
        </CartProvider>
      </MemoryRouter>
    );

    expect(await screen.findByText('SKU: SAM-S25-128')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /256GB \/ Titanium/i }));

    expect(screen.getByText('SKU: SAM-S25-256')).toBeInTheDocument();
    expect(screen.getByText('Ksh 132,000')).toBeInTheDocument();
  });

  it('initializes Paystack card checkout from CartPage and renders secure payment button', async () => {
    localStorage.setItem('token', 'user-jwt');
    localStorage.setItem(
      'cart',
      JSON.stringify([
        {
          _id: 'var-1',
          name: 'Samsung Galaxy S25 (256GB / Titanium)',
          variantLabel: '256GB / Titanium',
          price: 132000,
          quantity: 1,
          features: '5G',
          description: 'Flagship',
          photoUrls: ['https://cdn.example.com/s25.jpg'],
        },
      ])
    );

    global.fetch = vi.fn((input, init) => {
      const url = String(input);
      if (url.includes('/api/shipping/zones')) {
        return mockJsonResponse({
          zones: [{ id: 'nairobi_cbd', label: 'Nairobi CBD Rider', fee: 200, freeOver: 25000, eta: 'Same-day' }],
        });
      }
      if (url.includes('/api/orders') && init?.method === 'POST') {
        return mockJsonResponse(
          { order: { orderId: 'ORD-CARD-UI', totalCost: 132000 } },
          201
        );
      }
      if (url.includes('/api/payments/card/initialize') && init?.method === 'POST') {
        return mockJsonResponse({
          success: true,
          reference: 'EM-CARD-REF',
          authorizationUrl: 'https://checkout.paystack.com/live-link',
        });
      }
      return mockJsonResponse({});
    });

    render(
      <MemoryRouter>
        <CartProvider>
          <CartPage />
        </CartProvider>
      </MemoryRouter>
    );

    await screen.findByText(/Same-day/i);

    fireEvent.click(screen.getByRole('button', { name: /Proceed to Checkout/i }));
    fireEvent.change(screen.getByPlaceholderText('Email'), { target: { value: 'buyer@example.com' } });
    fireEvent.change(screen.getByPlaceholderText('Phone Number'), { target: { value: '0712345678' } });
    fireEvent.change(screen.getByPlaceholderText('Residential Address'), { target: { value: 'Westlands' } });
    fireEvent.change(screen.getByDisplayValue('Pay via M-Pesa'), { target: { value: 'card' } });
    fireEvent.click(screen.getByRole('button', { name: 'Place Order' }));

    const payLink = await screen.findByRole('link', { name: /Complete Card Payment \(Paystack\)/i });
    expect(payLink).toHaveAttribute('href', 'https://checkout.paystack.com/live-link');
  });
});
