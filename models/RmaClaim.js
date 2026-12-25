import mongoose from 'mongoose';

export const RMA_CLAIM_TYPES = ['doa_replacement', 'warranty', 'return'];
export const RMA_STATUSES = ['submitted', 'under_review', 'approved', 'rejected', 'resolved'];

const rmaClaimSchema = new mongoose.Schema(
  {
    claimNumber: { type: String, required: true, unique: true, index: true },
    order: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true, index: true },
    orderId: { type: String, required: true, index: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product' },
    productName: { type: String, required: true, trim: true },
    claimType: { type: String, enum: RMA_CLAIM_TYPES, required: true },
    reason: { type: String, required: true, trim: true, maxlength: 1000 },
    evidenceUrls: [String],
    status: { type: String, enum: RMA_STATUSES, default: 'submitted', index: true },
    adminNotes: { type: String, trim: true, maxlength: 1000 },
    resolvedAt: { type: Date },
  },
  { timestamps: true }
);

export default mongoose.model('RmaClaim', rmaClaimSchema);
