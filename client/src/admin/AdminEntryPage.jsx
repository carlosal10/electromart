// src/pages/AdminEntryPage.jsx
import React, { useState } from 'react';
import {
  FiShoppingCart,
  FiFolderPlus,
  FiImage,
  FiTag,
} from 'react-icons/fi';

import AddProductForm from '../components/forms/AddProductForm';
import AddCategoryForm from '../components/forms/AddCategoryForm';
import AddBannerForm from '../components/forms/AddBannerForm';
import AddBrandForm from '../components/forms/AddBrandForm';
import { toast } from 'react-toastify';
import { api } from '../utils/api';

import './AdminEntryPage.css';

const AdminEntryPage = () => {
  const [activeForm, setActiveForm] = useState('product');
  const [seeding, setSeeding] = useState(false);
  const [seedSummary, setSeedSummary] = useState(null);
  const [catalogVersion, setCatalogVersion] = useState(0);

  const handleProductSubmit = async (payload) => {
    try {
      await api.post('/api/products', payload);
      toast.success('Product added successfully!');
    } catch (err) {
      console.error('Failed to submit product:', err);
      toast.error(err.message || 'Failed to add product');
    }
  };

  const handleSeedStarterCatalog = async ({ includeProducts, includeBanners }) => {
    setSeeding(true);
    try {
      const { data } = await api.post('/api/admin/seed-starter-catalog', {
        includeProducts,
        includeBanners,
      });
      setSeedSummary(data?.summary || null);
      setCatalogVersion((v) => v + 1);
      toast.success(data?.message || 'Starter catalog loaded!');
    } catch (err) {
      toast.error(err.message || 'Failed to load starter catalog');
    } finally {
      setSeeding(false);
    }
  };

  const navItems = [
    { key: 'product', label: 'Add Product', icon: <FiShoppingCart /> },
    { key: 'category', label: 'Add Category', icon: <FiFolderPlus /> },
    { key: 'banner', label: 'Add Hero Banner', icon: <FiImage /> },
    { key: 'brand', label: 'Add Brand', icon: <FiTag /> },
  ];

  const renderForm = () => {
    switch (activeForm) {
      case 'product':
        return <AddProductForm key={catalogVersion} onSubmit={handleProductSubmit} />;
      case 'category':
        return <AddCategoryForm key={catalogVersion} />;
      case 'banner':
        return <AddBannerForm />;
      case 'brand':
        return <AddBrandForm key={catalogVersion} />;
      default:
        return <p style={{ padding: '1rem' }}>Select a form to continue</p>;
    }
  };

  return (
    <div className="admin-entry-container">
      <section
        aria-label="Quick Starter Catalog Setup"
        style={{
          background: '#f8fafc',
          border: '1px solid #cbd5e1',
          borderRadius: '10px',
          padding: '1rem 1.25rem',
          marginBottom: '1.25rem',
          color: '#0f172a',
        }}
      >
        <h3 style={{ margin: '0 0 0.35rem', fontSize: '1.05rem' }}>
          Quick Setup: Load Starter Categories, Banners &amp; Sample Products
        </h3>
        <p style={{ margin: '0 0 0.75rem', fontSize: '0.88rem', color: '#475569' }}>
          Instantly populate 6 Kenyan electronics categories (Car Audio, TVs, Smartphones, Networking, Power &amp; Computing) with brands — and optionally load 2 hero banners and 6 sample products using built-in images. Safe to run anytime (duplicates are skipped).
        </p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.65rem' }}>
          <button
            type="button"
            disabled={seeding}
            onClick={() => handleSeedStarterCatalog({ includeProducts: false, includeBanners: false })}
            style={{
              padding: '0.5rem 0.9rem',
              borderRadius: '6px',
              border: '1px solid #cbd5e1',
              background: '#ffffff',
              color: '#0f172a',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            {seeding ? 'Loading...' : 'Load Starter Categories Only'}
          </button>
          <button
            type="button"
            disabled={seeding}
            onClick={() => handleSeedStarterCatalog({ includeProducts: true, includeBanners: true })}
            style={{
              padding: '0.5rem 0.9rem',
              borderRadius: '6px',
              border: 'none',
              background: '#111827',
              color: '#ffffff',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            {seeding ? 'Loading...' : 'Load Full Starter Catalog (Categories + Banners + Products)'}
          </button>
        </div>
        {seedSummary && (
          <p style={{ margin: '0.65rem 0 0', fontSize: '0.85rem', color: '#166534', fontWeight: 600 }}>
            Done: {seedSummary.categoriesCreated} categories created, {seedSummary.categoriesUpdated} updated,{' '}
            {seedSummary.bannersCreated} banners added, {seedSummary.productsCreated} products added.
          </p>
        )}
      </section>

      <nav className="admin-entry-nav">
        {navItems.map(({ key, label, icon }) => (
          <button
            key={key}
            type="button"
            onClick={() => setActiveForm(key)}
            className={`nav-btn ${activeForm === key ? 'active' : ''}`}
          >
            {icon}
            <span>{label}</span>
          </button>
        ))}
      </nav>

      <div className="admin-entry-content">
        {renderForm()}
      </div>
    </div>
  );
};

export default AdminEntryPage;
