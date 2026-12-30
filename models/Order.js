import mongoose from 'mongoose';

export const ORDER_STATUSES = [
  'pending',
  'payment_requested',
  'paid',
  'failed',
  'cancelled',
  'fulfilled',
];

export const PAYMENT_STATUSES = ['pending', 'payment_requested', 'paid', 'failed', 'cod', 'refunded'];

const orderSchema = new mongoose.Schema(
  {
    orderId: { type: String, required: true, unique: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: false, index: true },
    isGuest: { type: Boolean, default: false },
    items: [
      {
        _id: false,
        productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product' },
        sku: String,
        variantLabel: String,
        name: String,
        price: Number,
        quantity: Number,
        includeInstallation: { type: Boolean, default: false },
        installationFee: { type: Number, default: 0 },
        warrantyMonths: { type: Number, default: 12 },
        photoUrl: String,
      },
    ],
    totalItems: Number,
    subtotal: Number,
    installationTotal: { type: Number, default: 0 },
    shippingZone: { type: String, default: 'pickup' },
    shippingFee: { type: Number, default: 0 },
    couponCode: { type: String },
    discountAmount: { type: Number, default: 0 },
    totalCost: Number,
    customerEmail: String,
    customerPhone: String,
    deliveryAddress: String,
    paymentMethod: String, // mpesa | cod
    paymentStatus: { type: String, enum: PAYMENT_STATUSES, default: 'pending', index: true },
    orderStatus: { type: String, enum: ORDER_STATUSES, default: 'pending', index: true },
    mpesaCheckoutRequestId: { type: String, index: true, sparse: true },
    mpesaReceiptNumber: { type: String, index: true, sparse: true },
    mpesaResultDesc: { type: String },
    stockReserved: { type: Boolean, default: false },
    reservationExpiresAt: { type: Date },
    paidAt: { type: Date },
    date: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

orderSchema.index({ date: -1 });

export default mongoose.model('Order', orderSchema);
