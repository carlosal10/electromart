import mongoose from 'mongoose';

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, unique: true, trim: true, lowercase: true, required: true },
    phone: { type: String, unique: true, trim: true, required: true },
    password: { type: String, required: true },
    role: { type: String, enum: ['user', 'admin'], default: 'user' },
    // Optional address field for user profiles
    address: { type: String, trim: true },
  },
  { timestamps: true }
);

export default mongoose.model('User', userSchema);
