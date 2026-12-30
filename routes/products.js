import express from 'express';
import mongoose from 'mongoose';
import Product from '../models/Product.js';
import { validate, productCreateRules, productUpdateRules } from '../middleware/validators.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { dispatchBackInStockAlerts } from './stockAlerts.js';

const router = express.Router();

const escapeRegex = (str) => String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const ALLOWED_CONDITIONS = ['new', 'refurbished', 'open-box'];

const sanitizeSpecs = (rawSpecs) => {
  if (!rawSpecs || typeof rawSpecs !== 'object' || Array.isArray(rawSpecs)) return undefined;
  const clean = {};
  for (const [k, v] of Object.entries(rawSpecs)) {
    const key = String(k || '').trim();
    const val = String(v ?? '').trim();
    if (key && val) clean[key] = val;
  }
  return clean;
};

const sanitizeVariants = (rawVariants) => {
  if (!Array.isArray(rawVariants)) return undefined;
  return rawVariants
    .map((v) => {
      const label = String(v?.label || '').trim();
      const price = Number(v?.price);
      if (!label || Number.isNaN(price) || price < 0) return null;
      const stock = Number(v?.stock ?? 0);
      const originalPrice = v?.originalPrice !== undefined ? Number(v.originalPrice) : undefined;
      return {
        label,
        ...(v?.sku ? { sku: String(v.sku).trim() } : {}),
        price,
        ...(originalPrice !== undefined && !Number.isNaN(originalPrice) && originalPrice >= 0
          ? { originalPrice }
          : {}),
        stock: Number.isNaN(stock) || stock < 0 ? 0 : Math.floor(stock),
      };
    })
    .filter(Boolean);
};

// CREATE PRODUCT
router.post('/', requireAuth, requireRole('admin'), validate(productCreateRules), async (req, res) => {
  try {
    const {
      name, price, stock, inStock, features, description,
      mainCategory, subcategory, brand, colors, sizes, variants,
      photoUrls, isPopular, seasonalOffer, bestChoice,
      sku, condition, warrantyMonths, installationFee, whatsInTheBox, specs,
    } = req.body;

    const numericPrice = Number(price);
    const numericStock = Number(stock);

    if (
      !name || Number.isNaN(numericPrice) || Number.isNaN(numericStock) ||
      !features || !description || !mainCategory || !subcategory || !brand ||
      !Array.isArray(photoUrls) || photoUrls.length === 0
    ) {
      return res.status(400).json({ error: 'All fields are required.' });
    }

    const seasonalFlag = Boolean(seasonalOffer);
    const parsedWarranty = warrantyMonths !== undefined ? Number(warrantyMonths) : 12;
    const parsedInstall = installationFee !== undefined ? Number(installationFee) : 0;

    const product = new Product({
      name: String(name).trim(),
      price: numericPrice,
      stock: numericStock,
      inStock: inStock === undefined ? numericStock > 0 : Boolean(inStock),
      features: String(features).trim(),
      description: String(description).trim(),
      mainCategory: String(mainCategory).trim(),
      subcategory: String(subcategory).trim(),
      brand: String(brand).trim(),
      colors: Array.isArray(colors) ? colors.map((c) => String(c).trim()).filter(Boolean) : [],
      sizes: Array.isArray(sizes) ? sizes.map((s) => String(s).trim()).filter(Boolean) : [],
      variants: sanitizeVariants(variants) || [],
      photoUrls: photoUrls.map((url) => String(url).trim()).filter(Boolean),
      sku: sku ? String(sku).trim() : undefined,
      condition: ALLOWED_CONDITIONS.includes(condition) ? condition : 'new',
      warrantyMonths: !Number.isNaN(parsedWarranty) && parsedWarranty >= 0 ? parsedWarranty : 12,
      installationFee: !Number.isNaN(parsedInstall) && parsedInstall >= 0 ? parsedInstall : 0,
      whatsInTheBox: Array.isArray(whatsInTheBox)
        ? whatsInTheBox.map((w) => String(w).trim()).filter(Boolean)
        : [],
      specs: sanitizeSpecs(specs) || {},
      isPopular: Boolean(isPopular),
      isSeasonal: seasonalFlag,
      seasonalOffer: seasonalFlag,
      bestChoice: Boolean(bestChoice),
    });

    await product.save();
    return res.status(201).json({ message: 'Product created successfully', product });
  } catch (err) {
    console.error('Error creating product:', err);
    return res.status(500).json({ error: err.message || 'Internal server error' });
  }
});

// READ PRODUCTS (all / filtered)
router.get('/', async (req, res) => {
  try {
    const {
      category,
      subcategory,
      brand,
      popular,
      seasonal,
      best,
      inStock,
      minPrice,
      maxPrice,
      limit,
      search,
      sort,
      order,
      page,
    } = req.query;
    const filter = {};
    const andClauses = [];

    if (category) {
      filter.mainCategory = { $regex: `^${escapeRegex(String(category).trim())}$`, $options: 'i' };
    }
    if (subcategory) {
      filter.subcategory = { $regex: `^${escapeRegex(String(subcategory).trim())}$`, $options: 'i' };
    }
    if (brand) {
      filter.brand = { $regex: `^${escapeRegex(String(brand).trim())}$`, $options: 'i' };
    }
    if (popular === 'true') filter.isPopular = true;
    if (seasonal === 'true') {
      andClauses.push({ $or: [{ seasonalOffer: true }, { isSeasonal: true }] });
    }
    if (best === 'true') filter.bestChoice = true;
    if (inStock === 'true') filter.inStock = true;

    const parsedMin = minPrice !== undefined && minPrice !== '' ? Number(minPrice) : NaN;
    const parsedMax = maxPrice !== undefined && maxPrice !== '' ? Number(maxPrice) : NaN;
    if (!Number.isNaN(parsedMin) || !Number.isNaN(parsedMax)) {
      filter.price = {};
      if (!Number.isNaN(parsedMin)) filter.price.$gte = parsedMin;
      if (!Number.isNaN(parsedMax)) filter.price.$lte = parsedMax;
    }

    if (search && String(search).trim()) {
      const safeRegex = { $regex: escapeRegex(String(search).trim()), $options: 'i' };
      andClauses.push({
        $or: [
          { name: safeRegex },
          { brand: safeRegex },
          { mainCategory: safeRegex },
          { subcategory: safeRegex },
          { description: safeRegex },
        ],
      });
    }

    if (andClauses.length === 1) {
      Object.assign(filter, andClauses[0]);
    } else if (andClauses.length > 1) {
      filter.$and = andClauses;
    }

    // Sorting: supports friendly presets (newest, price_asc, price_desc, popular, rating) and field+order
    let sortSpec = { createdAt: -1 };
    if (sort === 'price_asc') {
      sortSpec = { price: 1 };
    } else if (sort === 'price_desc') {
      sortSpec = { price: -1 };
    } else if (sort === 'popular') {
      sortSpec = { isPopular: -1, createdAt: -1 };
    } else if (sort === 'rating') {
      sortSpec = { ratingAverage: -1, reviewsCount: -1, createdAt: -1 };
    } else if (sort === 'newest') {
      sortSpec = { createdAt: -1 };
    } else if (sort && ['name', 'price', 'createdAt'].includes(sort)) {
      sortSpec = { [sort]: order === 'asc' ? 1 : -1 };
    }

    // Pagination
    const parsedPage = parseInt(page || '1', 10);
    const parsedLimit = parseInt(limit || '20', 10);
    const pageNum = Number.isNaN(parsedPage) ? 1 : Math.max(parsedPage, 1);
    const limitNum = Number.isNaN(parsedLimit) ? 20 : Math.min(Math.max(parsedLimit, 1), 100);
    const skip = (pageNum - 1) * limitNum;

    // Count total for pagination metadata
    const total = await Product.countDocuments(filter);
    const totalPages = Math.ceil(total / limitNum);

    const products = await Product.find(filter)
      .sort(sortSpec)
      .skip(skip)
      .limit(limitNum);

    return res.json({ products, page: pageNum, totalPages, total });
  } catch (err) {
    console.error('Error fetching products:', err);
    return res.status(500).json({ error: 'Failed to fetch products' });
  }
});

// DELETE
router.delete('/:id', requireAuth, requireRole('admin'), async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ error: 'Invalid product ID' });
  }
  try {
    const deleted = await Product.findByIdAndDelete(req.params.id);
    if (!deleted) return res.status(404).json({ error: 'Product not found' });
    return res.json({ message: 'Product deleted' });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to delete product' });
  }
});

// UPDATE (supports partial updates)
router.put('/:id', requireAuth, requireRole('admin'), validate(productUpdateRules), async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ error: 'Invalid product ID' });
  }

  try {
    const {
      name, price, stock, inStock, features, description,
      mainCategory, subcategory, brand, colors, sizes, variants,
      photoUrls, isPopular, seasonalOffer, bestChoice,
      sku, condition, warrantyMonths, installationFee, whatsInTheBox, specs,
    } = req.body;

    const updates = {};
    if (name !== undefined) updates.name = String(name).trim();
    if (price !== undefined) updates.price = Number(price);
    if (stock !== undefined) updates.stock = Number(stock);
    if (inStock !== undefined) updates.inStock = Boolean(inStock);
    if (features !== undefined) updates.features = String(features).trim();
    if (description !== undefined) updates.description = String(description).trim();
    if (mainCategory !== undefined) updates.mainCategory = String(mainCategory).trim();
    if (subcategory !== undefined) updates.subcategory = String(subcategory).trim();
    if (brand !== undefined) updates.brand = String(brand).trim();
    if (Array.isArray(colors)) updates.colors = colors.map((c) => String(c).trim()).filter(Boolean);
    if (Array.isArray(sizes)) updates.sizes = sizes.map((s) => String(s).trim()).filter(Boolean);
    const cleanVariants = sanitizeVariants(variants);
    if (cleanVariants !== undefined) updates.variants = cleanVariants;
    if (Array.isArray(photoUrls)) updates.photoUrls = photoUrls.map((url) => String(url).trim()).filter(Boolean);
    if (sku !== undefined) updates.sku = String(sku).trim();
    if (condition !== undefined && ALLOWED_CONDITIONS.includes(condition)) updates.condition = condition;
    if (warrantyMonths !== undefined && !Number.isNaN(Number(warrantyMonths)) && Number(warrantyMonths) >= 0) {
      updates.warrantyMonths = Number(warrantyMonths);
    }
    if (installationFee !== undefined && !Number.isNaN(Number(installationFee)) && Number(installationFee) >= 0) {
      updates.installationFee = Number(installationFee);
    }
    if (Array.isArray(whatsInTheBox)) {
      updates.whatsInTheBox = whatsInTheBox.map((w) => String(w).trim()).filter(Boolean);
    }
    const cleanSpecs = sanitizeSpecs(specs);
    if (cleanSpecs !== undefined) updates.specs = cleanSpecs;
    if (isPopular !== undefined) updates.isPopular = Boolean(isPopular);
    if (seasonalOffer !== undefined) {
      updates.seasonalOffer = Boolean(seasonalOffer);
      updates.isSeasonal = Boolean(seasonalOffer);
    }
    if (bestChoice !== undefined) updates.bestChoice = Boolean(bestChoice);

    const updated = await Product.findByIdAndUpdate(
      req.params.id,
      { $set: updates },
      { new: true, runValidators: true }
    );

    if (!updated) return res.status(404).json({ error: 'Product not found' });

    const restocked =
      updated.inStock !== false &&
      (typeof updated.stock !== 'number' || updated.stock > 0) &&
      (updates.inStock === true || (typeof updates.stock === 'number' && updates.stock > 0));
    if (restocked) {
      dispatchBackInStockAlerts(updated).catch(() => undefined);
    }

    return res.json({ message: 'Product updated', product: updated });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to update product' });
  }
});

// GET /api/products/:id
router.get('/:id', async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ error: 'Invalid product ID' });
  }
  try {
    const product = await Product.findById(req.params.id);
    if (!product) return res.status(404).json({ error: 'Product not found' });
    return res.json(product);
  } catch (err) {
    return res.status(400).json({ error: 'Invalid product ID' });
  }
});

export default router;

