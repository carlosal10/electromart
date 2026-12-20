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
