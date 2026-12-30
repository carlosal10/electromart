import React, { useContext, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CartContext } from '../context/CartContext';
import { toast } from 'react-toastify';
import { api } from '../utils/api';
import './styles.css';

const DEFAULT_ZONES = [
  { id: 'pickup', label: 'In-Store Pickup (Nairobi HQ)', fee: 0, freeOver: 0, eta: 'Ready in 2 hours (Mon–Sat)' },
  { id: 'nairobi_cbd', label: 'Nairobi CBD Rider', fee: 200, freeOver: 25000, eta: 'Same-day delivery (2–4 hrs)' },
  { id: 'nairobi_metro', label: 'Nairobi Metro & Suburbs', fee: 350, freeOver: 35000, eta: 'Same-day / Next business day' },
  { id: 'upcountry', label: 'Upcountry Courier (Nationwide)', fee: 600, freeOver: 50000, eta: '1–3 working days' },
];

const useCart = () => useContext(CartContext);

const CartPage = () => {
  const {
    cart,
    updateQuantity,
    toggleInstallation,
    removeFromCart,
    clearCart,
    totalItems,
    totalCost,
    orderId,
  } = useCart();

  const navigate = useNavigate();
  const [showCheckout, setShowCheckout] = useState(false);
  const [showProforma, setShowProforma] = useState(false);
  const [paymentComplete, setPaymentComplete] = useState(false);
  const [confirmedOrder, setConfirmedOrder] = useState(null);
  const [guestOrderToken, setGuestOrderToken] = useState('');
  const [cardAuthUrl, setCardAuthUrl] = useState('');
  const [paymentState, setPaymentState] = useState(null);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [retryingPayment, setRetryingPayment] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [zones, setZones] = useState(DEFAULT_ZONES);
  const [shippingZone, setShippingZone] = useState('nairobi_cbd');
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState(null);
  const [applyingCoupon, setApplyingCoupon] = useState(false);
  const [form, setForm] = useState({
    email: '',
    phone: '',
    address: '',
    paymentMethod: 'mpesa',
    mpesaPhone: '',
  });

  const isLoggedIn = Boolean(localStorage.getItem('token'));

  const getOrderAuthOpts = (overrideToken) => {
    const token = overrideToken || guestOrderToken;
    return !localStorage.getItem('token') && token
      ? { headers: { Authorization: `Bearer ${token}` } }
      : {};
  };

  // Verify returning Paystack Card checkout callback (?payment=card&reference=...)
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const params = new URLSearchParams(window.location.search);
    const reference = params.get('reference') || params.get('trxref');
    if (params.get('payment') !== 'card' || !reference) return undefined;

    let active = true;
    const verifyCard = async () => {
      try {
        const storedGuest = !localStorage.getItem('token')
          ? sessionStorage.getItem('guestOrderToken')
          : null;
        const opts = storedGuest ? { headers: { Authorization: `Bearer ${storedGuest}` } } : {};
        const { data } = await api.get(
          `/api/payments/card/verify/${encodeURIComponent(reference)}`,
          opts
        );
        if (!active || !data) return;
        setForm((prev) => ({ ...prev, paymentMethod: 'card' }));
        setConfirmedOrder({ orderId: data.orderId, totalCost: data.totalCost });
        setPaymentState(data);
        setPaymentComplete(true);
        if (data.paymentStatus === 'paid') {
          toast.success('Card payment confirmed!');
        }
      } catch (err) {
        if (active) toast.error(err.message || 'Could not verify card payment.');
      }
    };
    verifyCard();
    return () => {
      active = false;
    };
  }, []);

  // Load delivery zones from backend (falls back gracefully to defaults)
  useEffect(() => {
    let active = true;
    api
      .get('/api/shipping/zones')
      .then(({ data }) => {
        if (active && Array.isArray(data?.zones) && data.zones.length > 0) {
          setZones(data.zones);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const selectedZoneObj = useMemo(
    () => zones.find((z) => z.id === shippingZone) || zones[0] || DEFAULT_ZONES[0],
    [zones, shippingZone]
  );

  const estimatedInstallation = useMemo(
    () =>
      cart.reduce(
        (sum, item) =>
          sum +
          (item.includeInstallation && Number(item.installationFee) > 0
            ? Number(item.installationFee) * Number(item.quantity || 1)
            : 0),
        0
      ),
    [cart]
  );

  const estimatedShipping = useMemo(() => {
    if (!selectedZoneObj) return 0;
    if (selectedZoneObj.fee > 0 && selectedZoneObj.freeOver > 0 && totalCost >= selectedZoneObj.freeOver) {
      return 0;
    }
    return selectedZoneObj.fee;
  }, [selectedZoneObj, totalCost]);

  const estimatedDiscount = appliedCoupon?.discountAmount || 0;
  const estimatedGrandTotal = Math.max(
    0,
    totalCost + estimatedInstallation + estimatedShipping - estimatedDiscount
  );

  // Live poll M-Pesa payment status every 3s while awaiting user PIN confirmation
  useEffect(() => {
    if (
      !paymentComplete ||
      form.paymentMethod !== 'mpesa' ||
      !confirmedOrder?.orderId ||
      paymentState?.paymentStatus === 'paid' ||
      paymentState?.paymentStatus === 'failed' ||
      paymentState?.orderStatus === 'cancelled'
    ) {
      return undefined;
    }

    let cancelled = false;
    const poll = async () => {
      try {
        const opts =
          !localStorage.getItem('token') && guestOrderToken
            ? { headers: { Authorization: `Bearer ${guestOrderToken}` } }
            : {};
        const { data } = await api.get(
          `/api/payments/status/${encodeURIComponent(confirmedOrder.orderId)}`,
          opts
        );
        if (!cancelled && data) {
          setPaymentState(data);
        }
      } catch {
        // Keep polling gracefully on transient network blips
      }
    };

    const intervalId = setInterval(poll, 3000);
    return () => {
      cancelled = true;
      clearInterval(intervalId);
    };
  }, [
    paymentComplete,
    form.paymentMethod,
    confirmedOrder?.orderId,
    guestOrderToken,
    paymentState?.paymentStatus,
    paymentState?.orderStatus,
  ]);

  const handleApplyCoupon = async () => {
    const code = couponInput.trim().toUpperCase();
    if (!code) {
      toast.warn('Enter a promo code to apply.');
      return;
    }

    setApplyingCoupon(true);
    try {
      const { data } = await api.post('/api/coupons/validate', {
        code,
        subtotal: totalCost,
      });
      setAppliedCoupon(data);
      toast.success(`Promo code ${data.code} applied (- Ksh ${Number(data.discountAmount).toLocaleString()})`);
    } catch (err) {
      setAppliedCoupon(null);
      toast.error(err.message || 'Invalid promo code.');
    } finally {
      setApplyingCoupon(false);
    }
  };

  const handleCheckoutClick = () => {
    setShowCheckout(true);
  };

  const handlePlaceOrder = async () => {
    const hasUserToken = Boolean(localStorage.getItem('token'));

    if (!form.email.trim() || !form.phone.trim() || !form.address.trim()) {
      return toast.error('Please fill in email, phone number, and delivery address.');
    }

    if (form.paymentMethod === 'mpesa' && !form.mpesaPhone.trim()) {
      return toast.error('Enter a valid phone number for M-Pesa payment.');
    }

    const generatedOrderId =
      orderId || `ORD-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

    const orderPayload = {
      orderId: generatedOrderId,
      items: cart.map((item) => ({
        productId: item._id,
        quantity: item.quantity,
        ...(item.variantLabel ? { variantLabel: item.variantLabel } : {}),
        ...(item.includeInstallation ? { includeInstallation: true } : {}),
      })),
      customerEmail: form.email.trim(),
      customerPhone: form.phone.trim(),
      deliveryAddress: form.address.trim(),
      paymentMethod: form.paymentMethod,
      shippingZone,
      ...(appliedCoupon?.code ? { couponCode: appliedCoupon.code } : {}),
    };

    try {
      setIsLoading(true);
      setCardAuthUrl('');

      // 1. Create pending order (authenticated or guest checkout)
      const orderEndpoint = hasUserToken ? '/api/orders' : '/api/orders/guest';
      const { data: orderRes } = await api.post(orderEndpoint, orderPayload);
      const createdOrder = orderRes?.order || {
        orderId: generatedOrderId,
        totalCost: estimatedGrandTotal,
      };

      const issuedGuestToken = !hasUserToken && orderRes?.guestToken ? orderRes.guestToken : '';
      if (issuedGuestToken) {
        setGuestOrderToken(issuedGuestToken);
        try {
          sessionStorage.setItem('guestOrderToken', issuedGuestToken);
        } catch {
          // Ignore sessionStorage errors in restricted environments
        }
      }

      // 2. Payment provider step (M-Pesa STK Push or Paystack Card)
      if (form.paymentMethod === 'mpesa') {
        const { data: mpesaRes } = await api.post(
          '/api/payments/stkpush',
          {
            orderId: createdOrder.orderId,
            phone: form.mpesaPhone.trim(),
          },
          getOrderAuthOpts(issuedGuestToken)
        );

        if (!mpesaRes?.success) {
          throw new Error(mpesaRes?.error || 'Failed to send M-Pesa payment prompt.');
        }

        setPaymentState({
          orderId: createdOrder.orderId,
          paymentStatus: 'payment_requested',
          orderStatus: 'payment_requested',
          totalCost: createdOrder.totalCost,
        });
        toast.info('Check your phone to complete the M-Pesa payment prompt.');
      } else if (form.paymentMethod === 'card') {
        const callbackUrl =
          typeof window !== 'undefined' ? `${window.location.origin}/cart?payment=card` : '';
        const { data: cardRes } = await api.post(
          '/api/payments/card/initialize',
          {
            orderId: createdOrder.orderId,
            callbackUrl,
          },
          getOrderAuthOpts(issuedGuestToken)
        );

        if (!cardRes?.success || !cardRes?.authorizationUrl) {
          throw new Error(cardRes?.error || 'Failed to initialize card checkout.');
        }

        setCardAuthUrl(cardRes.authorizationUrl);
        setPaymentState({
          orderId: createdOrder.orderId,
          paymentStatus: 'payment_requested',
          orderStatus: 'payment_requested',
          totalCost: createdOrder.totalCost,
        });
        toast.info('Card checkout session ready — complete payment securely via Paystack.');
      }

      setConfirmedOrder(createdOrder);
      setPaymentComplete(true);
      clearCart();
      toast.success(
        form.paymentMethod === 'mpesa'
          ? 'Order created! Complete payment on your phone.'
          : form.paymentMethod === 'card'
          ? 'Order created! Complete card payment to confirm.'
          : 'Order placed successfully!'
      );
    } catch (err) {
      console.error(err);
      toast.error(err.message || 'Failed to place order');
    } finally {
      setIsLoading(false);
    }
  };

  const handleQueryMpesaStatus = async () => {
    if (!confirmedOrder?.orderId) return;
    setCheckingStatus(true);
    try {
      const { data } = await api.post(
        `/api/payments/query/${encodeURIComponent(confirmedOrder.orderId)}`,
        {},
        getOrderAuthOpts()
      );
      setPaymentState(data);
      if (data?.paymentStatus === 'paid') {
        toast.success('M-Pesa payment confirmed!');
      } else if (data?.paymentStatus === 'failed') {
        toast.warn(data?.mpesaResultDesc || 'M-Pesa payment was not completed.');
      } else {
        toast.info('Still awaiting M-Pesa PIN confirmation.');
      }
    } catch (err) {
      toast.error(err.message || 'Could not query M-Pesa status right now.');
    } finally {
      setCheckingStatus(false);
    }
  };

  const handleRetryMpesaPrompt = async () => {
    if (!confirmedOrder?.orderId || !form.mpesaPhone.trim()) return;
    setRetryingPayment(true);
    try {
      const { data } = await api.post(
        '/api/payments/stkpush',
        {
          orderId: confirmedOrder.orderId,
          phone: form.mpesaPhone.trim(),
        },
        getOrderAuthOpts()
      );
      if (!data?.success) {
        throw new Error(data?.error || 'Failed to resend M-Pesa prompt.');
      }
      setPaymentState((prev) => ({
        ...(prev || {}),
        paymentStatus: 'payment_requested',
        orderStatus: 'payment_requested',
        mpesaResultDesc: null,
      }));
      toast.info('New M-Pesa prompt sent! Check your phone.');
    } catch (err) {
      toast.error(err.message || 'Could not resend M-Pesa prompt.');
    } finally {
      setRetryingPayment(false);
    }
  };

  const renderOrderHeading = () => {
    if (form.paymentMethod === 'cod') return 'Order Confirmed (Cash on Delivery)';
    if (paymentState?.paymentStatus === 'paid') return 'Payment Confirmed — Order Paid';
    if (paymentState?.paymentStatus === 'failed') {
      return form.paymentMethod === 'card'
        ? 'Card Payment Not Completed'
        : 'M-Pesa Payment Not Completed';
    }
    return form.paymentMethod === 'card'
      ? 'Order Created — Complete Card Payment'
      : 'Order Created — Awaiting M-Pesa Confirmation';
  };

  return (
    <div className="cart-page">
      <h2>Your Cart</h2>

      {paymentComplete ? (
        <>
          <h3>{renderOrderHeading()}</h3>
          <div className="order-summary">
            <p><strong>Order ID:</strong> {confirmedOrder?.orderId}</p>
            <p>
              <strong>Verified Total:</strong> Ksh{' '}
              {Number(confirmedOrder?.totalCost ?? estimatedGrandTotal).toLocaleString()}
            </p>
            {Number(confirmedOrder?.installationTotal) > 0 && (
              <p>
                <strong>Installation Services:</strong> Ksh{' '}
                {Number(confirmedOrder.installationTotal).toLocaleString()}
              </p>
            )}
            {Number(confirmedOrder?.shippingFee) > 0 && (
              <p><strong>Delivery Fee:</strong> Ksh {Number(confirmedOrder.shippingFee).toLocaleString()}</p>
            )}
            {Number(confirmedOrder?.discountAmount) > 0 && (
              <p>
                <strong>Promo Savings ({confirmedOrder.couponCode}):</strong> - Ksh{' '}
                {Number(confirmedOrder.discountAmount).toLocaleString()}
              </p>
            )}
            <p>
              <strong>Payment Method:</strong>{' '}
              {form.paymentMethod === 'cod'
                ? 'Cash on Delivery'
                : form.paymentMethod === 'card'
                ? 'Card (Visa / Mastercard)'
                : 'M-Pesa STK Push'}
            </p>

            {form.paymentMethod === 'card' && (
              <div
                style={{
                  margin: '0.75rem 0',
                  padding: '0.85rem',
                  borderRadius: '8px',
                  background: paymentState?.paymentStatus === 'paid' ? '#dcfce7' : '#e0f2fe',
                }}
              >
                <p style={{ margin: '0 0 0.5rem' }}>
                  <strong>Card Payment Status:</strong>{' '}
                  {(paymentState?.paymentStatus || 'payment_requested').replace('_', ' ')}
                </p>
                {paymentState?.mpesaReceiptNumber && (
                  <p style={{ margin: '0 0 0.5rem' }}>
                    <strong>Payment Reference:</strong> {paymentState.mpesaReceiptNumber}
                  </p>
                )}
                {cardAuthUrl && paymentState?.paymentStatus !== 'paid' && (
                  <a
                    href={cardAuthUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      display: 'inline-block',
                      padding: '0.55rem 1rem',
                      borderRadius: '6px',
                      background: '#0f172a',
                      color: '#ffffff',
                      textDecoration: 'none',
                      fontWeight: 600,
                    }}
                  >
                    Complete Card Payment (Paystack)
                  </a>
                )}
              </div>
            )}

            {form.paymentMethod === 'mpesa' && (
              <div
                style={{
                  margin: '0.75rem 0',
                  padding: '0.85rem',
                  borderRadius: '8px',
                  background:
                    paymentState?.paymentStatus === 'paid'
                      ? '#dcfce7'
                      : paymentState?.paymentStatus === 'failed'
                      ? '#fee2e2'
                      : '#fef3c7',
                }}
              >
                <p style={{ margin: '0 0 0.5rem' }}>
                  <strong>Live Payment Status:</strong>{' '}
                  {(paymentState?.paymentStatus || 'payment_requested').replace('_', ' ')}
                </p>
                {paymentState?.mpesaReceiptNumber && (
                  <p style={{ margin: '0 0 0.5rem' }}>
                    <strong>M-Pesa Receipt:</strong> {paymentState.mpesaReceiptNumber}
                  </p>
                )}
                {paymentState?.mpesaResultDesc && (
                  <p style={{ margin: '0 0 0.5rem' }}>{paymentState.mpesaResultDesc}</p>
                )}

                {paymentState?.paymentStatus !== 'paid' && (
                  <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', marginTop: '0.5rem' }}>
                    <button
                      type="button"
                      onClick={handleQueryMpesaStatus}
                      disabled={checkingStatus}
                    >
                      {checkingStatus ? 'Checking M-Pesa...' : 'Check Payment Status'}
                    </button>
                    {paymentState?.paymentStatus === 'failed' && (
                      <button
                        type="button"
                        onClick={handleRetryMpesaPrompt}
                        disabled={retryingPayment}
                      >
                        {retryingPayment ? 'Resending...' : 'Resend M-Pesa Prompt'}
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            <p><strong>Email:</strong> {form.email}</p>
            <p><strong>Phone:</strong> {form.phone}</p>
            <p><strong>Address:</strong> {form.address}</p>
            <p>
              <strong>Expected Delivery:</strong>{' '}
              <span className="delivery-estimate">{selectedZoneObj?.eta || 'Within 1–3 working days'}</span>
            </p>
            <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', marginTop: '0.75rem' }}>
              {confirmedOrder?.orderId && (
                <button
                  type="button"
                  onClick={() => navigate(`/receipt/${encodeURIComponent(confirmedOrder.orderId)}`)}
                >
                  View Receipt &amp; Warranty
                </button>
              )}
              {isLoggedIn ? (
                <button type="button" onClick={() => navigate('/profile')}>
                  View My Orders
                </button>
              ) : (
                <button type="button" onClick={() => navigate('/track-order')}>
                  Track Order Anytime
                </button>
              )}
              <button type="button" onClick={() => navigate('/shop')}>
                Continue Shopping
              </button>
            </div>
          </div>
        </>
      ) : cart.length === 0 ? (
        <p style={{ textAlign: 'center', color: '#999', fontStyle: 'italic' }}>
          Your cart is empty.
        </p>
      ) : (
        <>
          <p><strong>Current Session Order ID:</strong> {orderId || '(Will be generated on checkout)'}</p>
          <table>
            <thead>
              <tr>
                <th>Image</th>
                <th>Product</th>
                <th>Specs</th>
                <th>Qty</th>
                <th>Price</th>
                <th>Total</th>
                <th>Remove</th>
              </tr>
            </thead>
            <tbody>
              {cart.map((item) => (
                <tr key={item._id}>
                  <td>
                    <img
                      src={item.photoUrls?.[0] || item.photoUrl || '/logo192.png'}
                      alt={item.name}
                      style={{ width: '60px', borderRadius: '6px' }}
                    />
                  </td>
                  <td>
                    <div>{item.name}</div>
                    {Number(item.installationFee) > 0 && toggleInstallation && (
                      <label
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.35rem',
                          marginTop: '0.35rem',
                          fontSize: '0.8rem',
                          color: '#0369a1',
                          cursor: 'pointer',
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={Boolean(item.includeInstallation)}
                          onChange={() => toggleInstallation(item._id)}
                        />
                        Add installation (+ Ksh {Number(item.installationFee).toLocaleString()}/unit)
                      </label>
                    )}
                  </td>
                  <td>
                    <small><strong>Features:</strong> {item.features}</small><br />
                    <small><strong>Description:</strong> {item.description}</small>
                  </td>
                  <td>
                    <input
                      type="number"
                      value={item.quantity}
                      min="1"
                      onChange={(e) => updateQuantity(item._id, +e.target.value)}
                    />
                  </td>
                  <td>Ksh {item.price}</td>
                  <td>Ksh {item.price * item.quantity}</td>
                  <td>
                    <button type="button" onClick={() => removeFromCart(item._id)}>
                      Remove
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="cart-summary">
            <div style={{ marginBottom: '1rem', display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
              <label htmlFor="delivery-zone-select" style={{ fontWeight: 600 }}>
                Delivery Option:
                <select
                  id="delivery-zone-select"
                  value={shippingZone}
                  onChange={(e) => setShippingZone(e.target.value)}
                  style={{ marginLeft: '0.5rem', padding: '0.4rem' }}
                >
                  {zones.map((z) => (
                    <option key={z.id} value={z.id}>
                      {z.label} — {z.fee === 0 ? 'Free' : `Ksh ${z.fee}`} ({z.eta})
                    </option>
                  ))}
                </select>
              </label>

              <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
                <input
                  type="text"
                  placeholder="Promo Code (e.g. SAVE10)"
                  aria-label="Promo code"
                  value={couponInput}
                  onChange={(e) => setCouponInput(e.target.value)}
                  style={{ padding: '0.45rem 0.65rem' }}
                />
                <button type="button" onClick={handleApplyCoupon} disabled={applyingCoupon}>
                  {applyingCoupon ? 'Applying...' : 'Apply Promo'}
                </button>
                {appliedCoupon && (
                  <button
                    type="button"
                    onClick={() => {
                      setAppliedCoupon(null);
                      setCouponInput('');
                    }}
                  >
                    Remove Promo
                  </button>
                )}
              </div>
            </div>

            <p><strong>Total Items:</strong> {totalItems}</p>
            <p><strong>Subtotal:</strong> Ksh {totalCost.toLocaleString()}</p>
            {estimatedInstallation > 0 && (
              <p>
                <strong>Installation Services:</strong> Ksh {estimatedInstallation.toLocaleString()}
              </p>
            )}
            <p>
              <strong>Delivery ({selectedZoneObj?.label}):</strong>{' '}
              {estimatedShipping === 0 ? 'Free' : `Ksh ${estimatedShipping.toLocaleString()}`}
            </p>
            {estimatedDiscount > 0 && (
              <p style={{ color: '#15803d' }}>
                <strong>Promo Discount ({appliedCoupon?.code}):</strong> - Ksh{' '}
                {estimatedDiscount.toLocaleString()}
              </p>
            )}
            <p style={{ fontSize: '1.1rem' }}>
              <strong>Estimated Total:</strong> Ksh {estimatedGrandTotal.toLocaleString()}
            </p>

            {!showCheckout ? (
              <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
                <button type="button" onClick={handleCheckoutClick}>
                  {isLoggedIn ? 'Proceed to Checkout' : 'Checkout as Guest'}
                </button>
                {!isLoggedIn && (
                  <button
                    type="button"
                    onClick={() => navigate('/login')}
                    style={{ backgroundColor: '#0f172a' }}
                  >
                    Login to Checkout
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowProforma((prev) => !prev)}
                  style={{ backgroundColor: '#1e293b' }}
                >
                  {showProforma ? 'Hide Proforma Quote' : 'Print / Save Proforma Quote'}
                </button>
                <button type="button" onClick={clearCart}>
                  Clear Cart
                </button>
              </div>
            ) : (
              <div className="checkout-form">
                <h3>{isLoggedIn ? 'Checkout Details' : 'Guest Checkout Details'}</h3>
                {!isLoggedIn && (
                  <p style={{ fontSize: '0.88rem', color: '#475569', marginBottom: '0.5rem' }}>
                    Ordering as a guest — no account needed. Have an account?{' '}
                    <Link to="/login">Sign in</Link>
                  </p>
                )}
                <input
                  type="email"
                  placeholder="Email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  required
                />
                <input
                  type="text"
                  placeholder="Phone Number"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  required
                />
                <input
                  type="text"
                  placeholder="Residential Address"
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  required
                />
                <select
                  value={form.paymentMethod}
                  onChange={(e) => setForm({ ...form, paymentMethod: e.target.value })}
                >
                  <option value="mpesa">Pay via M-Pesa</option>
                  <option value="card">Pay by Card (Visa / Mastercard)</option>
                  <option value="cod">Cash on Delivery</option>
                </select>
                {form.paymentMethod === 'mpesa' && (
                  <input
                    type="text"
                    placeholder="M-Pesa Phone Number"
                    value={form.mpesaPhone}
                    onChange={(e) => setForm({ ...form, mpesaPhone: e.target.value })}
                    required
                  />
                )}
                <button type="button" onClick={handlePlaceOrder} disabled={isLoading}>
                  {isLoading ? 'Processing...' : 'Place Order'}
                </button>
              </div>
            )}
          </div>

          {showProforma && (
            <section className="proforma-card" aria-label="Proforma Invoice Quote">
              <div className="proforma-header">
                <div>
                  <h3>Electromart — Proforma Quote</h3>
                  <p>Nairobi HQ, Kenya · +254 712 345 678 · support@electromart.com</p>
                </div>
                <div style={{ textAlign: 'right', fontSize: '0.88rem' }}>
                  <p style={{ margin: '0.15rem 0' }}>
                    <strong>Quote Ref:</strong> {orderId || 'PROFORMA-DRAFT'}
                  </p>
                  <p style={{ margin: '0.15rem 0' }}>
                    <strong>Date:</strong>{' '}
                    {new Date().toLocaleDateString('en-KE', {
                      year: 'numeric',
                      month: 'short',
                      day: 'numeric',
                    })}
                  </p>
                  <p style={{ margin: '0.15rem 0' }}>
                    <strong>Valid For:</strong> 7 Days
                  </p>
                </div>
              </div>

              <table>
                <thead>
                  <tr>
                    <th>Item</th>
                    <th>SKU</th>
                    <th>Qty</th>
                    <th>Unit Price</th>
                    <th>Line Total</th>
                  </tr>
                </thead>
                <tbody>
                  {cart.map((item) => (
                    <tr key={`proforma-${item._id}`}>
                      <td>
                        {item.name}
                        {item.includeInstallation && Number(item.installationFee) > 0 && (
                          <div style={{ fontSize: '0.78rem', color: '#0369a1' }}>
                            + Installation (Ksh {Number(item.installationFee).toLocaleString()}/unit)
                          </div>
                        )}
                      </td>
                      <td>{item.sku || '—'}</td>
                      <td>{item.quantity}</td>
                      <td>Ksh {Number(item.price || 0).toLocaleString()}</td>
                      <td>Ksh {(Number(item.price || 0) * Number(item.quantity || 1)).toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="proforma-totals">
                <div className="proforma-total-row">
                  <span>Subtotal</span>
                  <span>Ksh {totalCost.toLocaleString()}</span>
                </div>
                {estimatedInstallation > 0 && (
                  <div className="proforma-total-row">
                    <span>Installation Services</span>
                    <span>Ksh {estimatedInstallation.toLocaleString()}</span>
                  </div>
                )}
                <div className="proforma-total-row">
                  <span>Delivery ({selectedZoneObj?.label})</span>
                  <span>{estimatedShipping === 0 ? 'Free' : `Ksh ${estimatedShipping.toLocaleString()}`}</span>
                </div>
                {estimatedDiscount > 0 && (
                  <div className="proforma-total-row" style={{ color: '#15803d' }}>
                    <span>Promo Discount ({appliedCoupon?.code})</span>
                    <span>- Ksh {estimatedDiscount.toLocaleString()}</span>
                  </div>
                )}
                <div className="proforma-total-row" style={{ color: '#64748b', fontSize: '0.85rem' }}>
                  <span>VAT (16% inclusive)</span>
                  <span>Ksh {Math.round((estimatedGrandTotal * 16) / 116).toLocaleString()}</span>
                </div>
                <div className="proforma-total-row grand">
                  <span>Grand Total</span>
                  <span>Ksh {estimatedGrandTotal.toLocaleString()}</span>
                </div>
              </div>

              <div className="proforma-actions no-print">
                <button
                  type="button"
                  onClick={() => window.print()}
                  style={{ backgroundColor: '#111827' }}
                >
                  Print / Save PDF
                </button>
                <button
                  type="button"
                  onClick={() => setShowProforma(false)}
                  style={{ backgroundColor: '#64748b' }}
                >
                  Close Quote
                </button>
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
};

export default CartPage;
