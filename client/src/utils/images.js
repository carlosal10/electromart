/**
 * Optimizes Cloudinary image delivery URLs with automatic format/quality
 * and responsive width capping (`f_auto,q_auto,w_<width>,c_limit`).
 * Non-Cloudinary URLs, relative paths, and data URIs are returned unchanged.
 */
export const optimizeImageUrl = (url, { width, quality = 'auto', format = 'auto' } = {}) => {
  if (!url || typeof url !== 'string') return url || '';
  if (!url.includes('res.cloudinary.com') || !url.includes('/image/upload/')) {
    return url;
  }

  const marker = '/image/upload/';
  const idx = url.indexOf(marker);
  if (idx === -1) return url;

  const prefix = url.slice(0, idx + marker.length);
  const rest = url.slice(idx + marker.length);

  // Avoid double-transforming URLs that already contain f_auto or q_auto
  const firstSegment = rest.split('/')[0] || '';
  if (firstSegment.includes('f_auto') || firstSegment.includes('q_auto')) {
    return url;
  }

  const transforms = [`f_${format}`, `q_${quality}`];
  if (Number.isInteger(width) && width > 0) {
    transforms.push(`w_${width}`, 'c_limit');
  }

  return `${prefix}${transforms.join(',')}/${rest}`;
};
