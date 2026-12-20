import React, { useState, useEffect, useRef } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  MdAccountCircle,
  MdFavoriteBorder,
  MdShoppingCart,
  MdSearch,
  MdLocationOn,
  MdCategory,
  MdPhone,
} from 'react-icons/md';
import { useCart } from '../context/CartContext';
import { useCompare } from '../context/CompareContext';
import { api, apiUrl } from '../utils/api';
import './Navbar.css';

const Header = () => {
  const [searchQuery, setSearchQuery] = useState('');
  const [showCategories, setShowCategories] = useState(false);
  const [showAccountMenu, setShowAccountMenu] = useState(false);
  const [categories, setCategories] = useState([]);
  const [currentUser, setCurrentUser] = useState(null);

  const navigate = useNavigate();
  const location = useLocation();
  const { totalItems } = useCart();
  const compareCtx = useCompare();
  const compareCount = compareCtx?.compareList?.length || 0;

  const dropdownRef = useRef();
  const accountRef = useRef();

  useEffect(() => {
    const fetchCategories = async () => {
      try {
        const res = await fetch(apiUrl('/api/categories'));
        if (!res.ok) return;
        const data = await res.json();
        setCategories(Array.isArray(data) ? data : []);
      } catch (err) {
        console.error('Failed to load categories:', err);
      }
    };
    fetchCategories();
  }, []);

  // Keep current user session in sync when route changes (e.g. after login/logout)
  useEffect(() => {
    const token = localStorage.getItem('token');
    if (!token) {
      setCurrentUser(null);
      return undefined;
    }

    let active = true;
    api
      .get('/api/auth/me')
      .then(({ data }) => {
        if (active && data?.id) setCurrentUser(data);
      })
      .catch(() => {
        if (active) setCurrentUser(null);
      });

    return () => {
      active = false;
    };
  }, [location.pathname]);

  // Close dropdowns on outside click
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setShowCategories(false);
      }
      if (accountRef.current && !accountRef.current.contains(event.target)) {
        setShowAccountMenu(false);
      }
    };

    if (showCategories || showAccountMenu) {
      document.addEventListener('mousedown', handleClickOutside);
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [showCategories, showAccountMenu]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    const trimmed = searchQuery.trim();
    setShowCategories(false);
    if (trimmed) {
      navigate(`/shop?search=${encodeURIComponent(trimmed)}`);
    } else {
      navigate('/shop');
    }
  };

  const handleLogout = async () => {
    try {
      await api.post('/api/auth/logout');
    } catch {
      // Clear local session even if token was already expired
    }
    localStorage.removeItem('token');
    setCurrentUser(null);
    setShowAccountMenu(false);
    navigate('/');
  };

  return (
    <header className="header">
      {/* Top Bar */}
      <div className="header-top">
        <div className="location">
          <MdLocationOn size={18} />
          <span>Kenya · Delivery Nationwide</span>
        </div>
        <nav className="main-nav" aria-label="Quick filters">
          <Link to="/shop" className="nav-link-button">Shop All</Link>
          <Link to="/shop?seasonal=true" className="nav-link-button">Promotions</Link>
          <Link to="/shop?sort=newest" className="nav-link-button">Newest</Link>
          <Link to="/shop?popular=true" className="nav-link-button">Bestsellers</Link>
          <Link to="/shop?best=true" className="nav-link-button">On Sale</Link>
          <Link to="/compare" className="nav-link-button">
            Compare{compareCount > 0 ? ` (${compareCount})` : ''}
          </Link>
          <Link to="/shipping" className="nav-link-button">Delivery &amp; Returns</Link>
        </nav>
      </div>

      {/* Main Header */}
      <div className="header-main">
        <Link to="/" className="logo logo-link">Electromart</Link>

        <div className="search-container">
          <form className="search-bar" onSubmit={handleSearchSubmit} role="search">
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search TVs, car stereos, speakers, routers..."
              aria-label="Search products"
            />
            <button type="submit" className="search-icon" aria-label="Submit search">
              <MdSearch size={22} />
            </button>
          </form>
        </div>

        <div className="header-actions">
          <button
            type="button"
            className="nav-toggle"
            aria-expanded={showCategories}
            onClick={() => setShowCategories((prev) => !prev)}
          >
            <MdCategory size={18} style={{ marginRight: 6 }} />
            Categories
          </button>
          <div className="contact">
            <MdPhone size={18} style={{ marginRight: 6 }} />
            +254 712 345 678
          </div>
          <div className="action-icons">
            {currentUser ? (
              <div className="account-menu-wrapper" ref={accountRef}>
                <button
                  type="button"
                  className="icon-button"
                  title="Account menu"
                  aria-label="Account menu"
                  aria-expanded={showAccountMenu}
                  onClick={() => setShowAccountMenu((prev) => !prev)}
                  style={{ border: 'none', background: 'transparent', cursor: 'pointer' }}
                >
                  <MdAccountCircle size={22} />
                </button>
                {showAccountMenu && (
                  <div className="account-dropdown">
                    <div className="account-dropdown-header">
                      {currentUser.name || currentUser.email}
                    </div>
                    <Link to="/profile" onClick={() => setShowAccountMenu(false)}>
                      My Profile &amp; Orders
                    </Link>
                    {currentUser.role === 'admin' && (
                      <Link to="/admin" onClick={() => setShowAccountMenu(false)}>
                        Admin Dashboard
                      </Link>
                    )}
                    <button type="button" onClick={handleLogout}>
                      Logout
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <Link to="/login" className="icon-button" title="Login / Account" aria-label="Login">
                <MdAccountCircle size={22} />
              </Link>
            )}

            <Link to="/wishlist" className="icon-button" title="Wishlist" aria-label="Wishlist">
              <MdFavoriteBorder size={22} />
            </Link>
            <Link to="/cart" className="icon-button cart-icon-link" title="Cart" aria-label="Cart">
              <MdShoppingCart size={22} />
              {totalItems > 0 && <span className="nav-cart-badge">{totalItems}</span>}
            </Link>
          </div>
        </div>
      </div>

      {/* Mega Dropdown */}
      {showCategories && (
        <div className="mega-dropdown" ref={dropdownRef}>
          {categories.length ? (
            categories.map((cat) => (
              <div key={cat._id || cat.name} className="mega-col">
                <Link
                  to={`/category/${encodeURIComponent(cat.name)}`}
                  className="main-cat-title"
                  onClick={() => setShowCategories(false)}
                >
                  {cat.name}
                </Link>
                <ul className="mega-sub-list">
                  {cat.subcategories?.map((sub) => (
                    <li key={sub.name}>
                      <Link
                        to={`/category/${encodeURIComponent(cat.name)}/${encodeURIComponent(sub.name)}`}
                        onClick={() => setShowCategories(false)}
                      >
                        {sub.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))
          ) : (
            <p className="empty-message">No categories available</p>
          )}
        </div>
      )}
    </header>
  );
};

export default Header;
