import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { seedStarterCatalog } from '../utils/starterCatalog.js';

const run = async () => {
  try {
    await mongoose.connect(env.MONGO_URI);
    const summary = await seedStarterCatalog({ includeProducts: true, includeBanners: true });
    console.log('Starter catalog seeded successfully:', summary);
    await mongoose.connection.close(false);
    process.exit(0);
  } catch (err) {
    console.error('Failed to seed starter catalog:', err);
    process.exit(1);
  }
};

run();
