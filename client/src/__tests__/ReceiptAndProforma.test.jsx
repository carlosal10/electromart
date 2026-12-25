import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { vi } from 'vitest';

import OrderReceipt from '../pages/OrderReceipt';
import CartPage from '../pages/CartPage';
import { CartContext } from '../context/CartContext';

const mockJsonResponse = (data, status = 200) =>
  Promise.resolve({
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? 'OK' : 'Error',
    url: '/api/orders/ORD-777',
    headers: {
      get: () => 'application/json',
    },
    text: () => Promise.resolve(JSON.stringify(data)),
  });

describe('Official Digital Receipt & Instant Proforma Quote (Slice 4B)', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    localStorage.setItem('token', 'test-jwt');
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

  it('renders official digital receipt, M-Pesa code, warranty expiry, and 16% VAT breakdown', async () => {
    global.fetch = vi.fn(() =>
      mockJsonResponse({
        order: {
          orderId: 'ORD-777',
          date: '2026-12-20T10:00:00.000Z',
          orderStatus: 'paid',
          paymentStatus: 'paid',
          paymentMethod: 'mpesa',
          mpesaReceiptNumber: 'QWE987654',
          customerEmail: 'buyer@electromart.co.ke',
          customerPhone: '0712345678',
          deliveryAddress: 'Kilimani, Nairobi',
          shippingZone: 'nairobi_cbd',
          subtotal: 45000,
          shippingFee: 0,
          discountAmount: 0,
          totalCost: 45000,
          items: [
            {
              productId: 'p1',
              sku: 'PIO-DMH-6350',
              name: 'Pioneer DMH-Z6350BT',
              price: 45000,
              quantity: 1,
              warrantyMonths: 24,
            },
          ],
        },
      })
    );

    render(
      <MemoryRouter initialEntries={['/receipt/ORD-777']}>
        <Routes>
          <Route path="/receipt/:orderId" element={<OrderReceipt />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByText(/Official Digital Receipt & Warranty Certificate/i)).toBeInTheDocument();
    expect(screen.getAllByText(/ORD-777/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/QWE987654/).length).toBeGreaterThan(0);
    expect(screen.getByText('PIO-DMH-6350')).toBeInTheDocument();
    expect(screen.getByText(/24 mo \(until/i)).toBeInTheDocument();
    expect(screen.getByText(/VAT \(16% inclusive\)/i)).toBeInTheDocument();
    // 16% inclusive VAT on 45,000 = Math.round(45000 * 16 / 116) = 6,207
    expect(screen.getByText(/Ksh 6,207/)).toBeInTheDocument();
  });

  it('toggles an instant printable Proforma Quote with VAT and totals on CartPage', async () => {
    global.fetch = vi.fn(() =>
      mockJsonResponse({
        zones: [
          { id: 'nairobi_cbd', label: 'Nairobi CBD Rider', fee: 200, freeOver: 25000, eta: 'Same-day (2-4 hrs)' },
        ],
      })
    );

    const cartValue = {
      cart: [
        {
          _id: 'p2',
          sku: 'VIS-55UHD',
          name: 'Vision Plus 55" 4K TV',
          price: 58000,
          quantity: 1,
          features: '4K HDR, Android TV',
          description: 'Frameless Smart TV',
          photoUrls: ['https://cdn.example.com/tv.jpg'],
        },
      ],
      updateQuantity: vi.fn(),
      removeFromCart: vi.fn(),
      clearCart: vi.fn(),
      totalItems: 1,
      totalCost: 58000,
      orderId: 'ORD-QUOTE-1',
    };

    render(
      <MemoryRouter>
        <CartContext.Provider value={cartValue}>
          <CartPage />
        </CartContext.Provider>
      </MemoryRouter>
    );

    await screen.findByText(/Same-day \(2-4 hrs\)/i);

    fireEvent.click(screen.getByRole('button', { name: /Print \/ Save Proforma Quote/i }));

    expect(screen.getByRole('region', { name: /Proforma Invoice Quote/i })).toBeInTheDocument();
    expect(screen.getByText(/Electromart — Proforma Quote/i)).toBeInTheDocument();
    expect(screen.getByText('VIS-55UHD')).toBeInTheDocument();
    expect(screen.getByText(/VAT \(16% inclusive\)/i)).toBeInTheDocument();
    // 16% inclusive VAT on 58,000 (free shipping over 25,000) = Math.round(58000 * 16 / 116) = 8,000
    expect(screen.getByText(/Ksh 8,000/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Close Quote/i }));
    expect(screen.queryByRole('region', { name: /Proforma Invoice Quote/i })).not.toBeInTheDocument();
  });
});
