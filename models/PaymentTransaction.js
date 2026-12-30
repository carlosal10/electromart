import mongoose from 'mongoose';

const paymentTransactionSchema = new mongoose.Schema(
  {
    order: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true, index: true },
    orderId: { type: String, required: true, index: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: false, index: true },
    provider: { type: String, enum: ['mpesa', 'cod', 'card'], default: 'mpesa' },
    phone: { type: String },
    amount: { type: Number, required: true },
    checkoutRequestId: { type: String, index: true, sparse: true },
    merchantRequestId: { type: String },
    receiptNumber: { type: String, index: true, sparse: true },
    resultCode: { type: Number },
    resultDesc: { type: String },
    status: {
      type: String,
      enum: ['initiated', 'paid', 'failed', 'cancelled'],
      default: 'initiated',
      index: true,
    },
  },
  { timestamps: true }
);

export default mongoose.model('PaymentTransaction', paymentTransactionSchema);
