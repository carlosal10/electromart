import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { vi } from 'vitest';

import AdminEntryPage from '../admin/AdminEntryPage';
import AddProductForm from '../components/forms/AddProductForm';
import AddBannerForm from '../components/forms/AddBannerForm';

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

describe('Direct Image URL inputs & 1-Click Starter Catalog Loader', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    if (global.fetch?.mockReset) global.fetch.mockReset();
  });

  afterAll(() => {
    if (originalFetch) global.fetch = originalFetch;
    else delete global.fetch;
  });

  it('submits AddProductForm with pasted image URLs without needing Cloudinary upload', async () => {
    global.fetch = vi.fn(() =>
      mockJsonResponse([
        {
          name: 'Car Audio & Security',
          subcategories: [{ name: 'Car Stereos & Receivers', brands: ['Pioneer'] }],
        },
      ])
    );

    const onSubmit = vi.fn();
    render(<AddProductForm onSubmit={onSubmit} />);

    expect(await screen.findByRole('option', { name: 'Car Audio & Security' })).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText('Product Name'), { target: { value: 'Pioneer DMH' } });
    fireEvent.change(screen.getByPlaceholderText('Price (Ksh)'), { target: { value: '45000' } });
    fireEvent.change(screen.getByPlaceholderText('Stock'), { target: { value: '10' } });
    fireEvent.change(screen.getByPlaceholderText('Key Highlights'), { target: { value: 'CarPlay' } });
    fireEvent.change(screen.getByPlaceholderText('Product Description'), { target: { value: 'Receiver' } });

    fireEvent.change(screen.getByDisplayValue('Main Category'), {
      target: { value: 'Car Audio & Security' },
    });
    fireEvent.change(screen.getByDisplayValue('Subcategory'), {
      target: { value: 'Car Stereos & Receivers' },
    });
    fireEvent.change(screen.getByDisplayValue('Brand'), {
      target: { value: 'Pioneer' },
    });
    fireEvent.change(screen.getByLabelText('Product image URLs'), {
      target: { value: '/uploads/DMH-Z6350BT.jpg\nhttps://cdn.example.com/side.jpg' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Submit Product' }));

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0][0].photoUrls).toEqual([
      '/uploads/DMH-Z6350BT.jpg',
      'https://cdn.example.com/side.jpg',
    ]);
  });

  it('lets an admin paste a direct banner image URL in AddBannerForm and load starter catalog in AdminEntryPage', async () => {
    global.fetch = vi.fn((input, init) => {
      const url = String(input);
      if (url.includes('/api/admin/seed-starter-catalog') && init?.method === 'POST') {
        return mockJsonResponse({
          message: 'Starter catalog loaded successfully',
          summary: { categoriesCreated: 6, categoriesUpdated: 0, bannersCreated: 2, productsCreated: 6 },
        });
      }
      if (url.includes('/api/hero') && init?.method === 'POST') {
        return mockJsonResponse({ message: 'Banner added' }, 201);
      }
      return mockJsonResponse([]);
    });

    const { unmount } = render(<AddBannerForm />);
    fireEvent.change(screen.getByPlaceholderText('Title'), { target: { value: 'Car Audio Deals' } });
    fireEvent.change(screen.getByLabelText('Banner image URL'), {
      target: { value: '/uploads/DMH-Z6350BT.jpg' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Submit Banner' }));
    unmount();

    render(<AdminEntryPage />);
    fireEvent.click(
      screen.getByRole('button', { name: /Load Full Starter Catalog/i })
    );
    expect(
      await screen.findByText(/Done: 6 categories created, 0 updated, 2 banners added, 6 products added\./i)
    ).toBeInTheDocument();
  });
});
