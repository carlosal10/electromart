export const evaluateCoupon = (coupon, subtotal = 0, now = new Date()) => {
  if (!coupon || !coupon.active) {
    return { valid: false, reason: 'Promo code is invalid or inactive.', discountAmount: 0 };
  }

  if (coupon.expiresAt && new Date(coupon.expiresAt) <= now) {
    return { valid: false, reason: 'Promo code has expired.', discountAmount: 0 };
  }

  if (typeof coupon.usageLimit === 'number' && (coupon.usedCount || 0) >= coupon.usageLimit) {
    return { valid: false, reason: 'Promo code usage limit has been reached.', discountAmount: 0 };
  }

  const numericSubtotal = Math.max(0, Number(subtotal) || 0);
  const minAmount = Number(coupon.minOrderAmount || 0);
  if (numericSubtotal < minAmount) {
    return {
      valid: false,
      reason: `Minimum order of Ksh ${minAmount.toLocaleString()} required for this promo code.`,
      discountAmount: 0,
    };
  }

  let discount = 0;
  if (coupon.discountType === 'percentage') {
    discount = Math.round((numericSubtotal * Number(coupon.discountValue)) / 100);
    if (typeof coupon.maxDiscountAmount === 'number' && coupon.maxDiscountAmount > 0) {
      discount = Math.min(discount, coupon.maxDiscountAmount);
    }
  } else {
    discount = Math.round(Number(coupon.discountValue));
  }

  // Never exceed order subtotal
  discount = Math.max(0, Math.min(discount, numericSubtotal));

  return {
    valid: true,
    code: coupon.code,
    discountType: coupon.discountType,
    discountValue: coupon.discountValue,
    discountAmount: discount,
  };
};
