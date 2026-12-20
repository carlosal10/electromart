import React, { useEffect, useState } from 'react';
import { toast } from 'react-toastify';
import { api } from '../utils/api';

const ReviewSection = ({ productId }) => {
  const [reviews, setReviews] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');

  const isLoggedIn = !!localStorage.getItem('token');

  useEffect(() => {
    if (!productId) return undefined;
    let active = true;

    const loadReviews = async () => {
      setLoading(true);
      try {
        const { data } = await api.get(`/api/reviews/${productId}`);
        if (active) setReviews(Array.isArray(data) ? data : []);
      } catch {
        if (active) setReviews([]);
      } finally {
        if (active) setLoading(false);
      }
    };

    loadReviews();
    return () => {
      active = false;
    };
  }, [productId]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!isLoggedIn) {
      toast.info('Please log in to submit a review.');
      return;
    }

    setSubmitting(true);
    try {
      const { data } = await api.post(`/api/reviews/${productId}`, {
        rating: Number(rating),
        comment: comment.trim(),
      });
      if (data?.review) {
        setReviews((prev) => [data.review, ...prev]);
      }
      setComment('');
      setRating(5);
      toast.success('Review submitted!');
    } catch (err) {
      toast.error(err.message || 'Failed to submit review');
    } finally {
      setSubmitting(false);
    }
  };

  const averageRating =
    reviews.length > 0
      ? (reviews.reduce((sum, r) => sum + Number(r.rating || 0), 0) / reviews.length).toFixed(1)
      : null;

  return (
    <section className="product-reviews" style={{ marginTop: '2rem' }}>
      <h3>
        Customer Reviews{' '}
        {averageRating ? `(${averageRating} / 5 from ${reviews.length} reviews)` : ''}
      </h3>

      {isLoggedIn ? (
        <form
          onSubmit={handleSubmit}
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '0.75rem',
            maxWidth: '480px',
            marginBottom: '1.5rem',
          }}
        >
          <label htmlFor="review-rating">
            Rating
            <select
              id="review-rating"
              value={rating}
              onChange={(e) => setRating(Number(e.target.value))}
              style={{ marginLeft: '0.5rem', padding: '0.35rem' }}
            >
              <option value={5}>5 - Excellent</option>
              <option value={4}>4 - Good</option>
              <option value={3}>3 - Average</option>
              <option value={2}>2 - Fair</option>
              <option value={1}>1 - Poor</option>
            </select>
          </label>
          <textarea
            aria-label="Review comment"
            rows={3}
            placeholder="Share your experience with this product..."
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            maxLength={1000}
          />
          <button type="submit" disabled={submitting} style={{ alignSelf: 'flex-start' }}>
            {submitting ? 'Submitting...' : 'Submit Review'}
          </button>
        </form>
      ) : (
        <p style={{ color: '#555', marginBottom: '1rem' }}>Log in to write a review.</p>
      )}

      {loading ? (
        <p>Loading reviews...</p>
      ) : reviews.length === 0 ? (
        <p style={{ color: '#666' }}>No reviews yet. Be the first to review this product.</p>
      ) : (
        <ul style={{ listStyle: 'none', padding: 0, display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          {reviews.map((review, idx) => (
            <li
              key={review._id || idx}
              style={{
                border: '1px solid #e2e8f0',
                borderRadius: '8px',
                padding: '0.75rem 1rem',
                background: '#fff',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.25rem', gap: '0.5rem', flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <strong>{review.user?.name || 'Customer'}</strong>
                  {review.verifiedPurchase && (
                    <span
                      style={{
                        fontSize: '0.72rem',
                        fontWeight: 600,
                        padding: '0.12rem 0.45rem',
                        borderRadius: '999px',
                        background: '#dcfce7',
                        color: '#166534',
                      }}
                    >
                      Verified Purchase
                    </span>
                  )}
                </div>
                <span>{`${'★'.repeat(review.rating || 0)}${'☆'.repeat(5 - (review.rating || 0))}`}</span>
              </div>
              {review.comment && <p style={{ margin: 0 }}>{review.comment}</p>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};

export default ReviewSection;
