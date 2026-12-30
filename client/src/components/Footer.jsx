import React from 'react';
import './Footer.css';
import { FaCcVisa, FaCcMastercard } from 'react-icons/fa';
import { Link } from 'react-router-dom';

const Footer = () => (
  <footer className="site-footer">
    <div className="footer-content">
      <div className="footer-column">
        <h4>My Account</h4>
        <ul>
          <li><Link to="/login">Login</Link></li>
          <li><Link to="/signup">Register</Link></li>
          <li><Link to="/orders">My Orders</Link></li>
          <li><Link to="/track-order">Track Order</Link></li>
          <li><Link to="/profile">Profile</Link></li>
        </ul>
      </div>

      <div className="footer-column">
        <h4>Electromart Store</h4>
        <ul>
          <li><Link to="/shop">Shop All Electronics</Link></li>
          <li><Link to="/about">About Us</Link></li>
          <li><Link to="/privacy-policy">Privacy Policy</Link></li>
          <li><Link to="/terms">Terms of Service</Link></li>
        </ul>
      </div>

      <div className="footer-column">
        <h4>Customer Service</h4>
        <ul>
          <li><Link to="/wishlist">Wishlist</Link></li>
          <li><Link to="/compare">Compare Products</Link></li>
          <li><Link to="/shipping">Shipping &amp; Returns</Link></li>
          <li><Link to="/faq">FAQs</Link></li>
        </ul>
      </div>

      <div className="footer-column contact-info">
        <h4>Contact Us</h4>
        <p>Electromart HQ, Nairobi, Kenya</p>
        <p>Phone: +254 712 345 678</p>
        <p>Email: support@electromart.com</p>
        <p>Hours: Mon–Sat, 9am–6pm</p>
      </div>
    </div>

    <div className="footer-bottom">
      <p>&copy; {new Date().getFullYear()} Electromart. All rights reserved.</p>
      <div className="payment-icons" aria-label="Supported payment methods">
        <span style={{ fontWeight: 700, fontSize: '0.85rem', letterSpacing: '0.03em' }}>M-PESA</span>
        <span style={{ fontWeight: 600, fontSize: '0.8rem' }}>Cash on Delivery</span>
        <FaCcVisa aria-label="Visa" />
        <FaCcMastercard aria-label="Mastercard" />
      </div>
    </div>
  </footer>
);

export default Footer;
