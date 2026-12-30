import React, { Suspense, lazy } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import Navbar from './components/Navbar';
import Footer from './components/Footer';
import { ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';

import Home from './pages/Home';
import FloatingCart from './components/FloatingCart';
import MiniCart from './components/MiniCart';
import { CartProvider, useCart } from './context/CartContext';
import { CompareProvider } from './context/CompareContext';
import AdminRoute from './admin/AdminRoute';

const Shop = lazy(() => import('./pages/Shop'));
const ComparePage = lazy(() => import('./pages/ComparePage'));
const InfoPage = lazy(() => import('./pages/InfoPage'));
const Login = lazy(() => import('./pages/Login'));
const Signup = lazy(() => import('./pages/Signup'));
const ForgotPassword = lazy(() => import('./pages/ForgotPassword'));
const ResetPassword = lazy(() => import('./pages/ResetPassword'));
const Forbidden = lazy(() => import('./pages/Forbidden'));
const CartPage = lazy(() => import('./pages/CartPage'));
const ProductDetail = lazy(() => import('./components/ProductDetail'));
const Wishlist = lazy(() => import('./pages/Wishlist'));
const Profile = lazy(() => import('./pages/Profile'));
const OrderReceipt = lazy(() => import('./pages/OrderReceipt'));
const TrackOrder = lazy(() => import('./pages/TrackOrder'));

const AdminDashboard = lazy(() => import('./admin/AdminDashboard'));
const AdminOverview = lazy(() => import('./admin/AdminOverview'));
const AdminOrders = lazy(() => import('./admin/AdminOrders'));
const AdminProducts = lazy(() => import('./admin/AdminProducts'));
const AdminCoupons = lazy(() => import('./admin/AdminCoupons'));
const AdminUsers = lazy(() => import('./admin/AdminUsers'));
const AdminRma = lazy(() => import('./admin/AdminRma'));
const AdminEntryPage = lazy(() => import('./admin/AdminEntryPage'));

const PageLoader = () => (
  <div style={{ padding: '3rem 1rem', textAlign: 'center', color: '#475569' }}>
    Loading page...
  </div>
);

const AppRoutes = () => {
  const { isMiniCartOpen, setMiniCartOpen } = useCart();
  const location = useLocation();
  const isAdminRoute = location.pathname.startsWith('/admin');

  return (
    <>
      {!isAdminRoute && <Navbar />}

      <Suspense fallback={<PageLoader />}>
        <Routes>
          {/* Public Routes */}
          <Route path="/" element={<Home />} />
          <Route path="/shop" element={<Shop />} />
          <Route path="/compare" element={<ComparePage />} />
          <Route path="/products/popular" element={<Shop presetPopular />} />
          <Route path="/category/:category" element={<Shop />} />
          <Route path="/category/:category/:subcategory" element={<Shop />} />
          <Route path="/about" element={<InfoPage pageKey="about" />} />
          <Route path="/shipping" element={<InfoPage pageKey="shipping" />} />
          <Route path="/faq" element={<InfoPage pageKey="faq" />} />
          <Route path="/privacy-policy" element={<InfoPage pageKey="privacy" />} />
          <Route path="/terms" element={<InfoPage pageKey="terms" />} />
          <Route path="/cart" element={<CartPage />} />
          <Route path="/login" element={<Login />} />
          <Route path="/signup" element={<Signup />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/product/:id" element={<ProductDetail />} />
          <Route path="/wishlist" element={<Wishlist />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/receipt/:orderId" element={<OrderReceipt />} />
          <Route path="/track-order" element={<TrackOrder />} />
          <Route path="/orders" element={<Navigate to="/profile" replace />} />

          <Route path="/admin" element={<AdminRoute><AdminDashboard /></AdminRoute>}>
            <Route index element={<Navigate to="overview" replace />} />
            <Route path="overview" element={<AdminOverview />} />
            <Route path="orders" element={<AdminOrders />} />
            <Route path="products" element={<AdminProducts />} />
            <Route path="coupons" element={<AdminCoupons />} />
            <Route path="users" element={<AdminUsers />} />
            <Route path="returns" element={<AdminRma />} />
            <Route path="data-entry" element={<AdminEntryPage />} />
          </Route>

          <Route path="/forbidden" element={<Forbidden />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>

      {!isAdminRoute && (
        <>
          <Footer />
          <FloatingCart onClick={() => setMiniCartOpen(true)} />
          <MiniCart isOpen={isMiniCartOpen} onClose={() => setMiniCartOpen(false)} />
        </>
      )}

      <ToastContainer position="top-right" autoClose={2000} />
    </>
  );
};

const App = () => (
  <CartProvider>
    <CompareProvider>
      <AppRoutes />
    </CompareProvider>
  </CartProvider>
);

export default App;
