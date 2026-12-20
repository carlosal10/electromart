import React, { useContext, useState } from 'react';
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
  const [isLoading, setIsLoading] = useState(false);
  const [form, setForm] = useState({
    email: '',
    phone: '',
    address: '',
    paymentMethod: 'mpesa',
    mpesaPhone: '',
  });

  const isLoggedIn = !!localStorage.getItem('token');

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

      // 1. Create pending order on the backend (server calculates authoritative total)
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

  return (
    <div className="cart-page">
      <h2>Your Cart</h2>

      {paymentComplete ? (
        <>
          <h3>
            {form.paymentMethod === 'cod'
              ? 'Order Confirmed (Cash on Delivery)'
              : 'Order Created — Awaiting M-Pesa Confirmation'}
          </h3>
          <div className="order-summary">
            <p><strong>Order ID:</strong> {confirmedOrder?.orderId}</p>
            <p><strong>Verified Total:</strong> Ksh {Number(confirmedOrder?.totalCost ?? totalCost).toLocaleString()}</p>
            <p><strong>Payment Method:</strong> {form.paymentMethod === 'cod' ? 'Cash on Delivery' : 'M-Pesa STK Push'}</p>
            <p><strong>Email:</strong> {form.email}</p>
            <p><strong>Phone:</strong> {form.phone}</p>
            <p><strong>Address:</strong> {form.address}</p>
            <p><strong>Expected Delivery:</strong> <span className="delivery-estimate">Within 2–3 working days</span></p>
            <button onClick={() => navigate('/')}>Back to Shop</button>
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
                  <td><input type="number" value={item.quantity} min="1" onChange={(e) => updateQuantity(item._id, +e.target.value)} /></td>
                  <td>Ksh {item.price}</td>
                  <td>Ksh {item.price * item.quantity}</td>
                  <td><button onClick={() => removeFromCart(item._id)}>Remove</button></td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="cart-summary">
            <p><strong>Total Items:</strong> {totalItems}</p>
            <p><strong>Total Cost:</strong> Ksh {totalCost}</p>
            {!showCheckout ? (
              <>
                <button onClick={handleCheckoutClick}>Proceed to Checkout</button>
                <button onClick={clearCart} style={{ marginLeft: '1rem' }}>Clear Cart</button>
              </>
            ) : (
              <div className="checkout-form">
                <h3>Checkout Details</h3>
                <input type="email" placeholder="Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
                <input type="text" placeholder="Phone Number" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} required />
                <input type="text" placeholder="Residential Address" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} required />
                <select value={form.paymentMethod} onChange={(e) => setForm({ ...form, paymentMethod: e.target.value })}>
                  <option value="mpesa">Pay via M-Pesa</option>
                  <option value="cod">Cash on Delivery</option>
                </select>
                {form.paymentMethod === 'mpesa' && (
                  <input type="text" placeholder="M-Pesa Phone Number" value={form.mpesaPhone} onChange={(e) => setForm({ ...form, mpesaPhone: e.target.value })} required />
                )}
                <button onClick={handlePlaceOrder} disabled={isLoading}>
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
