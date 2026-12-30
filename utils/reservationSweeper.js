import Order from '../models/Order.js';
import { restoreStock } from './inventory.js';
import { logger } from './logger.js';

/**
 * Releases reserved stock for abandoned unpaid M-Pesa orders whose
 * reservation window (`reservationExpiresAt`) has elapsed.
 */
export const releaseExpiredReservations = async (now = new Date()) => {
  const expiredOrders = await Order.find({
    stockReserved: true,
    paymentMethod: { $in: ['mpesa', 'card'] },
    paymentStatus: { $in: ['pending', 'payment_requested'] },
    orderStatus: { $in: ['pending', 'payment_requested'] },
    reservationExpiresAt: { $lte: now },
  });

  if (!Array.isArray(expiredOrders) || expiredOrders.length === 0) {
    return { releasedCount: 0, orderIds: [] };
  }

  const releasedIds = [];
  for (const order of expiredOrders) {
    try {
      await restoreStock(order.items);
      order.stockReserved = false;
      order.orderStatus = 'cancelled';
      order.paymentStatus = 'failed';
      order.mpesaResultDesc = order.mpesaResultDesc || 'Payment reservation expired';
      await order.save();
      releasedIds.push(order.orderId);
    } catch (err) {
      logger.error({ err, orderId: order.orderId }, 'Failed to release expired stock reservation');
    }
  }

  if (releasedIds.length > 0) {
    logger.info({ releasedCount: releasedIds.length, orderIds: releasedIds }, 'Released expired order reservations');
  }

  return { releasedCount: releasedIds.length, orderIds: releasedIds };
};
