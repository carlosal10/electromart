import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { vi } from 'vitest';

import AdminProducts from '../admin/AdminProducts';
import AdminCoupons from '../admin/AdminCoupons';
import { buildCsvString, escapeCsvCell } from '../utils/csv';

const mockJsonResponse = (data, status = 200) =>
  Promise.resolve({
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? 'OK' : 'Error',
    url: '/api/admin',
    headers: {
      get: () => 'application/json',
    },
    text: () => Promise.resolve(JSON.stringify(data)),
  });

describe('Admin Power Tools: Edit Modal, Restock Demand, Coupons & CSV Export', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    if (global.fetch?.mockReset) global.fetch.mockReset();
  });

  afterAll(() => {
    if (originalFetch) global.fetch = originalFetch;
    else delete global.fetch;
  });

  it('escapes commas, quotes, and neutralizes spreadsheet formula injection in CSV export', () => {
    expect(escapeCsvCell('Sony "Pro", 55"')).toBe('"Sony ""Pro"", 55"""');
    expect(escapeCsvCell('=CMD()')).toBe("'=CMD()");
    expect(escapeCsvCell('+1234')).toBe("'+1234");

    const csv = buildCsvString(['Name', 'Price'], [['Pioneer Stereo', 45000]]);
    expect(csv).toBe('Name,Price\nPioneer Stereo,45000');
  });

  it('displays customer restock requests and edits a product in-place via modal in AdminProducts', async () => {
    global.fetch = vi.fn((input, init) => {
      const url = String(input);
      if (url.includes('/api/stock-alerts')) {
        return mockJsonResponse({
          alerts: [
            { _id: 'a1', product: 'p1', productName: 'Kenwood DDX419BT', email: 'a@b.com' },
            { _id: 'a2', product: 'p1', productName: 'Kenwood DDX419BT', email: 'c@d.com' },
          ],
        });
      }
      if (init?.method === 'PUT' && url.includes('/api/products/p1')) {
        return mockJsonResponse({
          product: {
            _id: 'p1',
            sku: 'KEN-419',
            name: 'Kenwood DDX419BT',
            mainCategory: 'Car Audio',
            subcategory: 'Stereos',
            brand: 'Kenwood',
            price: 34000,
            stock: 8,
            inStock: true,
          },
        });
      }
      return mockJsonResponse({
        products: [
          {
            _id: 'p1',
            sku: 'KEN-419',
            name: 'Kenwood DDX419BT',
            mainCategory: 'Car Audio',
            subcategory: 'Stereos',
            brand: 'Kenwood',
            price: 32000,
            stock: 0,
            inStock: false,
          },
        ],
      });
    });

    render(<AdminProducts />);

    expect(await screen.findByText(/Customer Back-in-Stock Requests \(2 waiting\)/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Restock' }));
    expect(screen.getByRole('dialog', { name: 'Edit Product' })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Price (KES)'), { target: { value: '34000' } });
    fireEvent.change(screen.getByLabelText('Stock Quantity'), { target: { value: '8' } });
    fireEvent.click(screen.getByLabelText('In Stock'));
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));

    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Edit Product' })).not.toBeInTheDocument());
    expect(screen.getByText('Ksh 34,000')).toBeInTheDocument();
    expect(screen.getByText('In Stock')).toBeInTheDocument();
  });

  it('creates, pauses, and deletes promo codes in AdminCoupons', async () => {
    global.fetch = vi.fn((input, init) => {
      const url = String(input);
      if (init?.method === 'POST' && url.includes('/api/coupons')) {
        return mockJsonResponse(
          {
            coupon: {
              _id: 'c1',
              code: 'KARIBU10',
              discountType: 'percentage',
              discountValue: 10,
              minOrderAmount: 5000,
              usedCount: 0,
              usageLimit: 50,
              active: true,
            },
          },
          201
        );
      }
      if (init?.method === 'PATCH' && url.includes('/api/coupons/c1/toggle')) {
        return mockJsonResponse({
          coupon: {
            _id: 'c1',
            code: 'KARIBU10',
            discountType: 'percentage',
            discountValue: 10,
            minOrderAmount: 5000,
            usedCount: 0,
            usageLimit: 50,
            active: false,
          },
        });
      }
      if (init?.method === 'DELETE' && url.includes('/api/coupons/c1')) {
        return mockJsonResponse({ message: 'Promo code deleted' });
      }
      return mockJsonResponse({ coupons: [] });
    });

    render(<AdminCoupons />);

    expect(await screen.findByText(/No promo codes created yet/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Promo Code'), { target: { value: 'karibu10' } });
    fireEvent.change(screen.getByLabelText('Discount (%)'), { target: { value: '10' } });
    fireEvent.change(screen.getByLabelText('Min Order (KES)'), { target: { value: '5000' } });
    fireEvent.change(screen.getByLabelText('Usage Limit'), { target: { value: '50' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create Promo Code' }));

    expect(await screen.findByText('KARIBU10')).toBeInTheDocument();
    expect(screen.getByText('Active')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
    expect(await screen.findByText('Paused')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(screen.queryByText('KARIBU10')).not.toBeInTheDocument());
  });
});
