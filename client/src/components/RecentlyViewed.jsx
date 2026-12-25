import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { optimizeImageUrl } from '../utils/images';
import { clearRecentlyViewed, getRecentlyViewed } from '../utils/recentlyViewed';

const FALLBACK_IMG =
  'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="320" height="240"><rect width="100%" height="100%" fill="%23f2f2f2"/><text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" fill="%23999" font-family="Arial" font-size="16">No image</text></svg>';

const RecentlyViewed = ({ excludeId }) => {
  const [items, setItems] = useState([]);

  useEffect(() => {
    setItems(getRecentlyViewed(excludeId).slice(0, 6));
  }, [excludeId]);

  if (items.length === 0) return null;

  const handleClear = () => {
    clearRecentlyViewed();
    setItems([]);
  };

  return (
    <section
      aria-label="Recently Viewed Products"
      style={{
        maxWidth: '1200px',
        margin: '1.5rem auto',
        padding: '1.25rem',
        background: '#ffffff',
        borderRadius: '10px',
        border: '1px solid #e2e8f0',
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: '1rem',
        }}
      >
        <h3 style={{ margin: 0, color: '#0f172a', fontSize: '1.15rem' }}>Recently Viewed</h3>
        <button
          type="button"
          onClick={handleClear}
          style={{
            background: 'transparent',
            border: '1px solid #cbd5e1',
            borderRadius: '6px',
            padding: '0.25rem 0.6rem',
            fontSize: '0.8rem',
            color: '#475569',
            cursor: 'pointer',
          }}
        >
          Clear history
        </button>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))',
          gap: '0.9rem',
        }}
      >
        {items.map((item) => (
          <Link
            key={item._id}
            to={`/product/${item._id}`}
            style={{
              textDecoration: 'none',
              color: '#0f172a',
              border: '1px solid #e2e8f0',
              borderRadius: '8px',
              padding: '0.65rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.4rem',
              background: '#f8fafc',
            }}
          >
            <img
              src={optimizeImageUrl(item.photoUrl, { width: 400 }) || FALLBACK_IMG}
              alt={item.name}
              loading="lazy"
              style={{
                width: '100%',
                height: '120px',
                objectFit: 'contain',
                background: '#ffffff',
                borderRadius: '6px',
              }}
              onError={(e) => {
                e.currentTarget.src = FALLBACK_IMG;
              }}
            />
            {item.brand && (
              <span style={{ fontSize: '0.72rem', color: '#64748b', textTransform: 'uppercase' }}>
                {item.brand}
              </span>
            )}
            <strong style={{ fontSize: '0.88rem', lineHeight: 1.3 }}>{item.name}</strong>
            <span style={{ fontSize: '0.88rem', color: '#dc2626', fontWeight: 700 }}>
              Ksh {Number(item.price || 0).toLocaleString('en-KE')}
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
};

export default RecentlyViewed;
