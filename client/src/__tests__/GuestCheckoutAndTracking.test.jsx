import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';

import CartPage from '../pages/CartPage';
import TrackOrder from '../pages/TrackOrder';
import { CartProvider } from '../context/CartContext';

const mockJsonResponse = (data, status = 200) =>
  Promise.resolve({
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? 'OK' : 'Error',
    url: '/api/orders',
    headers: {
      get: () => 'application/json',
    },
    text: () => Promise.resolve(JSON.stringify(data)),
  });

describe('Guest Checkout, Installation Add-on, and Order Tracking UI (Phase 2B)', () => {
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

  it('lets an unauthenticated shopper add installation and complete Guest Checkout', async () => {
    localStorage.setItem(
      'cart',
      JSON.stringify([
        {
          _id: 'prod-1',
          name: 'Pioneer DMH-Z6350BT',
          price: 40000,
          installationFee: 2500,
          includeInstallation: false,
          quantity: 1,
          features: 'CarPlay',
          description: 'Double DIN',
          photoUrls: ['https://cdn.example.com/pioneer.jpg'],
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
      if (url.includes('/api/orders/guest') && init?.method === 'POST') {
        const body = JSON.parse(init.body);
        expect(body.items[0].includeInstallation).toBe(true);
        return mockJsonResponse(
          {
            order: {
              orderId: 'ORD-GUEST-UI',
              subtotal: 40000,
              installationTotal: 2500,
              shippingFee: 0,
              totalCost: 42500,
            },
            guestToken: 'guest-jwt-123',
          },
          201
        );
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

    // Wait for zones fetch to settle
    await screen.findByText(/Same-day/i);

    fireEvent.click(screen.getByLabelText(/Add installation/i));
    expect(screen.getByText(/Installation Services:/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Checkout as Guest/i }));
    fireEvent.change(screen.getByPlaceholderText('Email'), { target: { value: 'guest@example.com' } });
    fireEvent.change(screen.getByPlaceholderText('Phone Number'), { target: { value: '0712345678' } });
    fireEvent.change(screen.getByPlaceholderText('Residential Address'), { target: { value: 'Kilimani' } });
    fireEvent.change(screen.getByDisplayValue('Pay via M-Pesa'), { target: { value: 'cod' } });
    fireEvent.click(screen.getByRole('button', { name: 'Place Order' }));

    expect(await screen.findByText(/Order Confirmed \(Cash on Delivery\)/i)).toBeInTheDocument();
    expect(screen.getByText(/ORD-GUEST-UI/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Track Order Anytime/i })).toBeInTheDocument();
    await waitFor(() => expect(sessionStorage.getItem('guestOrderToken')).toBe('guest-jwt-123'));
  });

  it('tracks an order and renders status timeline and M-Pesa receipt on TrackOrder', async () => {
    global.fetch = vi.fn(() =>
      mockJsonResponse({
        order: {
          orderId: 'ORD-TRACK-55',
          date: '2026-12-30T10:00:00.000Z',
          orderStatus: 'paid',
          paymentMethod: 'mpesa',
          paymentStatus: 'paid',
          mpesaReceiptNumber: 'XYZ789123',
          shippingZone: 'nairobi_cbd',
          subtotal: 40000,
          installationTotal: 2500,
          shippingFee: 0,
          discountAmount: 0,
          totalCost: 42500,
          items: [
            {
              name: 'Pioneer DMH-Z6350BT',
              quantity: 1,
              price: 40000,
              includeInstallation: true,
              installationFee: 2500,
            },
          ],
        },
      })
    );

    render(
      <MemoryRouter>
        <TrackOrder />
      </MemoryRouter>
    );

    fireEvent.change(screen.getByLabelText('Order ID'), { target: { value: 'ORD-TRACK-55' } });
    fireEvent.change(screen.getByLabelText('Email or Phone Number'), { target: { value: '0712345678' } });
    fireEvent.click(screen.getByRole('button', { name: 'Track Order' }));

    expect(await screen.findByText(/Order ORD-TRACK-55/i)).toBeInTheDocument();
    expect(screen.getByText(/XYZ789123/)).toBeInTheDocument();
    expect(screen.getByText(/Installation Services/i)).toBeInTheDocument();
    expect(screen.getByText(/Payment Confirmed/i)).toBeInTheDocument();
  });
});
