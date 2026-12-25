import { describe, expect, it } from 'vitest';
import { optimizeImageUrl } from '../utils/images';

describe('Cloudinary responsive image optimization helper', () => {
  it('injects f_auto, q_auto, and width limit into Cloudinary upload URLs', () => {
    const raw = 'https://res.cloudinary.com/electromart/image/upload/v1700000/products/stereo.jpg';
    const optimized = optimizeImageUrl(raw, { width: 600 });
    expect(optimized).toBe(
      'https://res.cloudinary.com/electromart/image/upload/f_auto,q_auto,w_600,c_limit/v1700000/products/stereo.jpg'
    );
  });

  it('does not double-transform Cloudinary URLs that already specify f_auto or q_auto', () => {
    const already = 'https://res.cloudinary.com/electromart/image/upload/f_auto,q_auto/v1/item.png';
    expect(optimizeImageUrl(already, { width: 400 })).toBe(already);
  });

  it('leaves non-Cloudinary URLs, relative paths, and data URIs untouched', () => {
    expect(optimizeImageUrl('https://example.com/photo.jpg', { width: 600 })).toBe(
      'https://example.com/photo.jpg'
    );
    expect(optimizeImageUrl('/images/fallback.jpg', { width: 600 })).toBe('/images/fallback.jpg');
    expect(optimizeImageUrl('data:image/svg+xml;utf8,<svg></svg>', { width: 600 })).toBe(
      'data:image/svg+xml;utf8,<svg></svg>'
    );
    expect(optimizeImageUrl('')).toBe('');
  });
});
