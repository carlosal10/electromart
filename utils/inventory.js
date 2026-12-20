import Product from '../models/Product.js';

export class InsufficientStockError extends Error {
  constructor(message) {
    super(message);
    this.name = 'InsufficientStockError';
    this.status = 409;
  }
}

/**
 * Atomically reserves stock for all order items.
 * If any item cannot be reserved (race condition or out of stock),
 * rolls back every item already decremented in this call.
 */
export const reserveStock = async (items = []) => {
  const reserved = [];

  try {
    for (const item of items) {
      if (!item?.productId || !item?.quantity || item.quantity < 1) continue;

      const result = await Product.updateOne(
        {
          _id: item.productId,
          inStock: true,
          stock: { $gte: item.quantity },
        },
        { $inc: { stock: -item.quantity } }
      );

      if (!result || result.modifiedCount !== 1) {
        throw new InsufficientStockError(
          `Insufficient stock for ${item.name || 'requested product'}`
        );
      }

      reserved.push(item);

      // Flip inStock flag when inventory hits zero
      await Product.updateOne(
        { _id: item.productId, stock: { $lte: 0 } },
        { $set: { inStock: false } }
      );
    }
  } catch (err) {
    if (reserved.length > 0) {
      await restoreStock(reserved);
    }
    throw err;
  }
};

/**
 * Restores previously reserved stock when an order is cancelled or payment fails.
 */
export const restoreStock = async (items = []) => {
  for (const item of items) {
    if (!item?.productId || !item?.quantity || item.quantity < 1) continue;

    await Product.updateOne(
      { _id: item.productId },
      {
        $inc: { stock: item.quantity },
        $set: { inStock: true },
      }
    );
  }
};
