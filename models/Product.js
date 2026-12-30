import mongoose from 'mongoose';

const productSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    price: { type: Number, required: true },
    stock: { type: Number, default: 0 },
    inStock: { type: Boolean, default: true },

    mainCategory: { type: String, required: true, index: true },
    subcategory: { type: String, required: true, index: true },
    brand: { type: String, required: true, index: true },

    colors: [String], // e.g., ["Red", "Black"]
    sizes: [String], // e.g., ["S", "M", "L"]
    variants: [
      {
        _id: false,
        label: { type: String, required: true, trim: true },
        sku: { type: String, trim: true },
        price: { type: Number, required: true, min: 0 },
        originalPrice: { type: Number, min: 0 },
        stock: { type: Number, default: 0, min: 0 },
      },
    ],

    sku: { type: String, trim: true, index: true, sparse: true },
    condition: {
      type: String,
      enum: ['new', 'refurbished', 'open-box'],
      default: 'new',
    },
    warrantyMonths: { type: Number, default: 12, min: 0 },
    installationFee: { type: Number, default: 0, min: 0 },
    whatsInTheBox: [String],
    specs: { type: Map, of: String, default: {} },

    features: { type: String },
    description: { type: String },

    isPopular: { type: Boolean, default: false, index: true },
    isSeasonal: { type: Boolean, default: false },
    seasonalOffer: { type: Boolean, default: false, index: true },
    bestChoice: { type: Boolean, default: false, index: true },

    ratingAverage: { type: Number, default: 0, min: 0, max: 5 },
    reviewsCount: { type: Number, default: 0, min: 0 },

    photoUrls: [String], // Cloudinary image URLs
  },
  { timestamps: true }
);

productSchema.index({ createdAt: -1 });
productSchema.index({ price: 1 });

export default mongoose.model('Product', productSchema);
