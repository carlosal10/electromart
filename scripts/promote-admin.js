import mongoose from 'mongoose';

import { env } from '../config/env.js';
import User from '../models/User.js';

const email = (process.argv[2] || '').trim().toLowerCase();

if (!email) {
  console.error('Usage: node scripts/promote-admin.js <user-email>');
  process.exit(1);
}

const run = async () => {
  await mongoose.connect(env.MONGO_URI);
  try {
    const user = await User.findOneAndUpdate(
      { email },
      { $set: { role: 'admin' } },
      { new: true }
    ).select('name email role');

    if (!user) {
      console.error(`No user found with email: ${email}`);
      process.exitCode = 1;
      return;
    }

    console.info(`Promoted ${user.email} (${user.name}) to role=${user.role}`);
  } finally {
    await mongoose.disconnect();
  }
};

run().catch((err) => {
  console.error('Failed to promote admin user:', err?.message || err);
  process.exit(1);
});
