import React, { useState, useEffect } from 'react';
import { toast } from 'react-toastify';
import { api } from '../../utils/api';
import './FormStyles.css';

const AddCategoryForm = () => {
  const [categories, setCategories] = useState([]);
  const [mainCategory, setMainCategory] = useState('');
  const [newMainCategory, setNewMainCategory] = useState('');
  const [newSubcategory, setNewSubcategory] = useState('');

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

  const handleAddMainCategory = async () => {
    if (!newMainCategory.trim()) return;
    try {
      const { data } = await api.post('/api/categories', { name: newMainCategory.trim() });
      setCategories(prev => [...prev, data.category]);
      toast.success('Main category added!');
      setNewMainCategory('');
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleAddSubcategory = async () => {
    if (!mainCategory || !newSubcategory.trim()) return;
    try {
      const { data } = await api.put(
        `/api/categories/${encodeURIComponent(mainCategory)}/add-sub`,
        { name: newSubcategory.trim() }
      );
      if (data?.category) {
        setCategories(prev => prev.map(cat => (cat._id === data.category._id ? data.category : cat)));
      }
      toast.success('Subcategory added!');
      setNewSubcategory('');
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <div className="admin-form">
      <h3>Add Categories</h3>

      <div className="form-inline">
        <input
          type="text"
          placeholder="New Main Category"
          value={newMainCategory}
          onChange={(e) => setNewMainCategory(e.target.value)}
        />
        <button type="button" className="btn-red" onClick={handleAddMainCategory}>
          Add Main
        </button>
      </div>

      <div className="form-inline">
        <select value={mainCategory} onChange={(e) => setMainCategory(e.target.value)}>
          <option value="">Select Main Category</option>
          {categories.map(cat => (
            <option key={cat._id} value={cat.name}>{cat.name}</option>
          ))}
        </select>
        <input
          type="text"
          placeholder="New Subcategory"
          value={newSubcategory}
          onChange={(e) => setNewSubcategory(e.target.value)}
        />
        <button type="button" className="btn-red" onClick={handleAddSubcategory}>
          Add Subcategory
        </button>
      </div>
    </div>
  );
};

export default AddCategoryForm;
