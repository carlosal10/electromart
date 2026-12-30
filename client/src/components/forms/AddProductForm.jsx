import React, { useEffect, useState } from 'react';
import { toast } from 'react-toastify';
import { api } from '../../utils/api';
import { uploadAdminImage } from '../../utils/uploads';
import './FormStyles.css'; // Shared styling for all forms

const ProductForm = ({ onSubmit }) => {
  const [form, setForm] = useState({
    name: '',
    price: '',
    stock: '',
    description: '',
    features: '',
    inStock: true,
    colors: '',
    sizes: '',
    photoUrls: [],
    isPopular: false,
    highlightTag: '',
    sku: '',
    condition: 'new',
    warrantyMonths: '12',
    installationFee: '0',
    whatsInTheBox: '',
    specsText: '',
    imageUrlsText: '',
  });

  const [categories, setCategories] = useState([]);
  const [mainCategory, setMainCategory] = useState('');
  const [subcategory, setSubcategory] = useState('');
  const [brand, setBrand] = useState('');
  const [previews, setPreviews] = useState([]);

  useEffect(() => {
    async function fetchCategories() {
      try {
        const { data } = await api.get('/api/categories');
        setCategories(Array.isArray(data) ? data : []);
      } catch (err) {
        toast.error('Failed to load categories');
      }
    }
    fetchCategories();
  }, []);

  const getSubcategories = () => {
    const cat = categories.find(c => c.name === mainCategory);
    return cat?.subcategories || [];
  };

  const getBrands = () => {
    const sub = getSubcategories().find(s => s.name === subcategory);
    return sub?.brands || [];
  };

  const parseImageUrlsText = (text) =>
    String(text || '')
      .split(/[\n,]/)
      .map((u) => u.trim())
      .filter(Boolean);

  const handleChange = e => {
    const { name, value } = e.target;
    setForm(prev => ({ ...prev, [name]: value }));
  };

  const handleImageChange = async e => {
    const files = Array.from(e.target.files || []);
    const uploads = [];

    for (const file of files) {
      try {
        const secureUrl = await uploadAdminImage(file, 'electromart/products');
        uploads.push(secureUrl);
      } catch (err) {
        toast.error(err.message || 'Image upload failed');
      }
    }

    if (uploads.length > 0) {
      setForm(prev => ({
        ...prev,
        photoUrls: Array.from(new Set([...prev.photoUrls, ...uploads])),
      }));
      setPreviews(prev => Array.from(new Set([...prev, ...uploads])));
    }
  };

  const parseSpecsText = (text) => {
    const result = {};
    for (const line of String(text || '').split('\n')) {
      const idx = line.indexOf(':');
      if (idx > 0) {
        const key = line.slice(0, idx).trim();
        const val = line.slice(idx + 1).trim();
        if (key && val) result[key] = val;
      }
    }
    return result;
  };

  const combinedPhotoUrls = Array.from(
    new Set([...form.photoUrls, ...parseImageUrlsText(form.imageUrlsText)])
  );

  const handleSubmit = e => {
    e.preventDefault();

    if (!mainCategory || !subcategory || !brand) {
      return toast.error('Category path incomplete');
    }

    if (combinedPhotoUrls.length === 0) {
      return toast.error('Add at least one image URL or upload a photo.');
    }

    const payload = {
      ...form,
      photoUrls: combinedPhotoUrls,
      colors: form.colors.split(',').map(c => c.trim()).filter(Boolean),
      sizes: form.sizes.split(',').map(s => s.trim()).filter(Boolean),
      whatsInTheBox: form.whatsInTheBox.split(',').map(w => w.trim()).filter(Boolean),
      specs: parseSpecsText(form.specsText),
      warrantyMonths: Number(form.warrantyMonths || 12),
      installationFee: Number(form.installationFee || 0),
      seasonalOffer: form.highlightTag === 'seasonal-offer',
      bestChoice: form.highlightTag === 'best-choice',
      mainCategory,
      subcategory,
      brand,
    };

    onSubmit(payload);
  };

  return (
    <form className="admin-form" onSubmit={handleSubmit}>
      <h3>Add Product</h3>

      <div className="form-grid">
        <input name="name" placeholder="Product Name" value={form.name} onChange={handleChange} required />
        <input name="sku" placeholder="SKU / Model Code (optional)" value={form.sku} onChange={handleChange} />
        <input name="price" type="number" placeholder="Price (Ksh)" value={form.price} onChange={handleChange} required />
        <input name="stock" type="number" placeholder="Stock" value={form.stock} onChange={handleChange} required />

        <select
          value={form.inStock}
          onChange={e => setForm(prev => ({ ...prev, inStock: e.target.value === 'true' }))}
        >
          <option value="true">In Stock</option>
          <option value="false">Out of Stock</option>
        </select>

        <select name="condition" value={form.condition} onChange={handleChange}>
          <option value="new">Brand New</option>
          <option value="refurbished">Certified Refurbished</option>
          <option value="open-box">Open Box</option>
        </select>

        <input name="warrantyMonths" type="number" min="0" placeholder="Warranty (months)" value={form.warrantyMonths} onChange={handleChange} />
        <input name="installationFee" type="number" min="0" placeholder="Installation Fee (Ksh, optional)" value={form.installationFee} onChange={handleChange} />

        {/* Popular product checkbox */}
        <label className="checkbox-label">
          <input
            type="checkbox"
            name="isPopular"
            checked={form.isPopular}
            onChange={(e) =>
              setForm((prev) => ({ ...prev, isPopular: e.target.checked }))
            }
          />
          Mark as Popular Product
        </label>

        {/* Highlight Tag Selector */}
        <select
          name="highlightTag"
          value={form.highlightTag}
          onChange={handleChange}
          className="input-field"
        >
          <option value="">No Highlight</option>
          <option value="seasonal-offer">Seasonal Offer</option>
          <option value="best-choice">Best Choice</option>
          <option value="flash-sale">Flash Sale</option>
        </select>

        <input name="colors" placeholder="Colors (comma separated)" value={form.colors} onChange={handleChange} />
        <input name="sizes" placeholder="Sizes (comma separated)" value={form.sizes} onChange={handleChange} />
      </div>

      <input name="whatsInTheBox" placeholder="What's in the box (comma separated, e.g. Stereo, Wiring Harness, Remote)" value={form.whatsInTheBox} onChange={handleChange} />
      <textarea name="specsText" placeholder="Structured Specs (one per line, e.g. Screen Size: 6.8 inch)" rows={3} value={form.specsText} onChange={handleChange} />
      <textarea name="features" placeholder="Key Highlights" rows={3} value={form.features} onChange={handleChange} />
      <textarea name="description" placeholder="Product Description" rows={3} value={form.description} onChange={handleChange} />

      <div className="form-grid">
        <select value={mainCategory} onChange={e => { setMainCategory(e.target.value); setSubcategory(''); setBrand(''); }}>
          <option value="">Main Category</option>
          {categories.map(c => <option key={c.name} value={c.name}>{c.name}</option>)}
        </select>

        <select value={subcategory} onChange={e => { setSubcategory(e.target.value); setBrand(''); }} disabled={!mainCategory}>
          <option value="">Subcategory</option>
          {getSubcategories().map(sub => <option key={sub.name} value={sub.name}>{sub.name}</option>)}
        </select>

        <select value={brand} onChange={e => setBrand(e.target.value)} disabled={!subcategory}>
          <option value="">Brand</option>
          {getBrands().map(b => <option key={b} value={b}>{b}</option>)}
        </select>
      </div>

      <textarea
        name="imageUrlsText"
        aria-label="Product image URLs"
        placeholder="Paste Image URLs (one per line or comma-separated, e.g. https://... or /uploads/DMH-Z6350BT.jpg) — or upload files below"
        rows={2}
        value={form.imageUrlsText}
        onChange={handleChange}
      />

      <input type="file" multiple accept="image/*" onChange={handleImageChange} />
      <div className="preview-grid">
        {Array.from(new Set([...previews, ...combinedPhotoUrls])).map((src, i) => (
          <img key={`${src}-${i}`} src={src} alt="preview" className="preview-img" />
        ))}
      </div>

      <button type="submit" className="btn-red">Submit Product</button>
    </form>
  );
};

export default ProductForm;
