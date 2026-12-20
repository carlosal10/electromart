import React, { useContext, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CartContext } from '../context/CartContext';
import { toast } from 'react-toastify';
import { api } from '../utils/api';
import './styles.css';

const useCart = () => useContext(CartContext);

const CartPage = () => {
  const {
    cart,
    updateQuantity,
    removeFromCart,
    clearCart,
    totalItems,
    totalCost,
    orderId,
  } = useCart();

  const navigate = useNavigate();
  const [showCheckout, setShowCheckout] = useState(false);
  const [paymentComplete, setPaymentComplete] = useState(false);
  const [confirmedOrder, setConfirmedOrder] = useState(null);
  const [paymentState, setPaymentState] = useState(null);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [retryingPayment, setRetryingPayment] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [form, setForm] = useState({
    email: '',
    phone: '',
    address: '',
    paymentMethod: 'mpesa',
    mpesaPhone: '',
  });

  const isLoggedIn = !!localStorage.getItem('token');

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
        const { data } = await api.get(
          `/api/payments/status/${encodeURIComponent(confirmedOrder.orderId)}`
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
    paymentState?.paymentStatus,
    paymentState?.orderStatus,
  ]);

  const handleCheckoutClick = () => {
    if (!isLoggedIn) {
      toast.info('Please login or signup to complete checkout.');
      return navigate('/login');
    }
    setShowCheckout(true);
  };

  const handlePlaceOrder = async () => {
    const token = localStorage.getItem('token');
    if (!token) {
      toast.error('You must be logged in to place an order.');
      return navigate('/login');
    }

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
      })),
      customerEmail: form.email.trim(),
      customerPhone: form.phone.trim(),
      deliveryAddress: form.address.trim(),
      paymentMethod: form.paymentMethod,
    };

    try {
      setIsLoading(true);

      // 1. Create pending order on the backend (server calculates authoritative total & reserves stock)
      const { data: orderRes } = await api.post('/api/orders', orderPayload);
      const createdOrder = orderRes?.order || { orderId: generatedOrderId, totalCost };

      // 2. If M-Pesa, trigger STK Push for the server-verified order
      if (form.paymentMethod === 'mpesa') {
        const { data: mpesaRes } = await api.post('/api/payments/stkpush', {
          orderId: createdOrder.orderId,
          phone: form.mpesaPhone.trim(),
        });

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
      }

      setConfirmedOrder(createdOrder);
      setPaymentComplete(true);
      clearCart();
      toast.success(
        form.paymentMethod === 'mpesa'
          ? 'Order created! Complete payment on your phone.'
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
        `/api/payments/query/${encodeURIComponent(confirmedOrder.orderId)}`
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
      const { data } = await api.post('/api/payments/stkpush', {
        orderId: confirmedOrder.orderId,
        phone: form.mpesaPhone.trim(),
      });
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
    if (paymentState?.paymentStatus === 'failed') return 'M-Pesa Payment Not Completed';
    return 'Order Created — Awaiting M-Pesa Confirmation';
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
              {Number(confirmedOrder?.totalCost ?? totalCost).toLocaleString()}
            </p>
            <p>
              <strong>Payment Method:</strong>{' '}
              {form.paymentMethod === 'cod' ? 'Cash on Delivery' : 'M-Pesa STK Push'}
            </p>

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
              <span className="delivery-estimate">Within 2–3 working days</span>
            </p>
            <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', marginTop: '0.75rem' }}>
              <button type="button" onClick={() => navigate('/profile')}>
                View My Orders
              </button>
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
                  <td>{item.name}</td>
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
            <p><strong>Total Items:</strong> {totalItems}</p>
            <p><strong>Total Cost:</strong> Ksh {totalCost}</p>
            {!showCheckout ? (
              <>
                <button type="button" onClick={handleCheckoutClick}>
                  Proceed to Checkout
                </button>
                <button type="button" onClick={clearCart} style={{ marginLeft: '1rem' }}>
                  Clear Cart
                </button>
              </>
            ) : (
              <div className="checkout-form">
                <h3>Checkout Details</h3>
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
        </>
      )}
    </div>
  );
};

export default CartPage;
