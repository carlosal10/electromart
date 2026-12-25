import axios from 'axios';
import { logger } from './logger.js';

const formatKES = (amount) => `Ksh ${Number(amount || 0).toLocaleString('en-KE')}`;

const normalizePhoneE164 = (raw) => {
  const digits = String(raw || '').replace(/[\s\-+]/g, '');
  if (/^0[17]\d{8}$/.test(digits)) return `+254${digits.slice(1)}`;
  if (/^254[17]\d{8}$/.test(digits)) return `+${digits}`;
  return digits ? `+${digits}` : null;
};

export const sendEmailNotification = async ({ to, subject, text, html }) => {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.NOTIFICATION_FROM_EMAIL || 'Electromart <orders@electromart.co.ke>';

  if (!apiKey || !to) {
    logger.info({ channel: 'email', delivered: false, subject }, 'Email provider not configured; skipped');
    return { delivered: false, channel: 'email' };
  }

  try {
    await axios.post(
      'https://api.resend.com/emails',
      { from, to: [to], subject, text, html: html || `<p>${text}</p>` },
      { headers: { Authorization: `Bearer ${apiKey}` }, timeout: 5000 }
    );
    return { delivered: true, channel: 'email' };
  } catch (err) {
    logger.warn({ err: err.message, channel: 'email', subject }, 'Email notification failed');
    return { delivered: false, channel: 'email', error: err.message };
  }
};

export const sendSmsNotification = async ({ to, message }) => {
  const apiKey = process.env.AT_API_KEY;
  const username = process.env.AT_USERNAME;
  const phone = normalizePhoneE164(to);

  if (!apiKey || !username || !phone) {
    logger.info({ channel: 'sms', delivered: false }, 'SMS provider not configured; skipped');
    return { delivered: false, channel: 'sms' };
  }

  const isSandbox = (process.env.AT_ENV || 'sandbox').toLowerCase() !== 'production';
  const endpoint = isSandbox
    ? 'https://api.sandbox.africastalking.com/version1/messaging'
    : 'https://api.africastalking.com/version1/messaging';

  const body = new URLSearchParams({
    username,
    to: phone,
    message,
  });

  try {
    await axios.post(endpoint, body.toString(), {
      headers: {
        apiKey,
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      timeout: 5000,
    });
    return { delivered: true, channel: 'sms' };
  } catch (err) {
    logger.warn({ err: err.message, channel: 'sms' }, 'SMS notification failed');
    return { delivered: false, channel: 'sms', error: err.message };
  }
};

export const sendWhatsAppNotification = async ({ to, message }) => {
  const token = process.env.WHATSAPP_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const normalized = normalizePhoneE164(to);
  const waRecipient = normalized ? normalized.replace(/^\+/, '') : null;

  if (!token || !phoneNumberId || !waRecipient) {
    logger.info({ channel: 'whatsapp', delivered: false }, 'WhatsApp provider not configured; skipped');
    return { delivered: false, channel: 'whatsapp' };
  }

  try {
    await axios.post(
      `https://graph.facebook.com/v20.0/${phoneNumberId}/messages`,
      {
        messaging_product: 'whatsapp',
        to: waRecipient,
        type: 'text',
        text: { body: message },
      },
      { headers: { Authorization: `Bearer ${token}` }, timeout: 5000 }
    );
    return { delivered: true, channel: 'whatsapp' };
  } catch (err) {
    logger.warn({ err: err.message, channel: 'whatsapp' }, 'WhatsApp notification failed');
    return { delivered: false, channel: 'whatsapp', error: err.message };
  }
};

const dispatchChannels = async ({ email, phone, subject, message }) => {
  const results = await Promise.all([
    email ? sendEmailNotification({ to: email, subject, text: message }) : Promise.resolve({ delivered: false, channel: 'email' }),
    phone ? sendSmsNotification({ to: phone, message }) : Promise.resolve({ delivered: false, channel: 'sms' }),
    phone ? sendWhatsAppNotification({ to: phone, message }) : Promise.resolve({ delivered: false, channel: 'whatsapp' }),
  ]);
  return results;
};

export const notifyOrderCreated = (order) =>
  dispatchChannels({
    email: order?.customerEmail,
    phone: order?.customerPhone,
    subject: `Electromart Order ${order?.orderId} Received`,
    message: `Thank you for shopping with Electromart! Order ${order?.orderId} (${formatKES(order?.totalCost)}) has been received. Payment method: ${order?.paymentMethod?.toUpperCase() || 'MPESA'}.`,
  });

export const notifyPaymentConfirmed = (order) =>
  dispatchChannels({
    email: order?.customerEmail,
    phone: order?.customerPhone,
    subject: `Payment Confirmed — Electromart Order ${order?.orderId}`,
    message: `Payment of ${formatKES(order?.totalCost)} confirmed for Order ${order?.orderId}${order?.mpesaReceiptNumber ? ` (M-Pesa Receipt: ${order.mpesaReceiptNumber})` : ''}. Your digital warranty receipt is ready in your Profile.`,
  });

export const notifyPaymentFailed = (order) =>
  dispatchChannels({
    email: order?.customerEmail,
    phone: order?.customerPhone,
    subject: `M-Pesa Payment Not Completed — Order ${order?.orderId}`,
    message: `Your M-Pesa payment for Order ${order?.orderId} was not completed${order?.mpesaResultDesc ? ` (${order.mpesaResultDesc})` : ''}. You can retry payment anytime from your checkout page.`,
  });

export const notifyOrderStatusUpdated = (order) =>
  dispatchChannels({
    email: order?.customerEmail,
    phone: order?.customerPhone,
    subject: `Order ${order?.orderId} Status: ${order?.orderStatus}`,
    message: `Your Electromart Order ${order?.orderId} status is now "${String(order?.orderStatus || '').replace('_', ' ')}".`,
  });

export const notifyRmaStatusUpdated = (claim) =>
  dispatchChannels({
    email: claim?.user?.email,
    phone: claim?.user?.phone,
    subject: `Electromart Claim ${claim?.claimNumber} Update`,
    message: `Your ${String(claim?.claimType || '').replace('_', ' ')} claim ${claim?.claimNumber} for ${claim?.productName} is now "${String(claim?.status || '').replace('_', ' ')}".${claim?.adminNotes ? ` Note: ${claim.adminNotes}` : ''}`,
  });

export const notifyBackInStock = ({ email, phone, product }) =>
  dispatchChannels({
    email,
    phone,
    subject: `Back in Stock: ${product?.name} — Electromart Kenya`,
    message: `Good news! ${product?.name} (${formatKES(product?.price)}) is back in stock at Electromart Kenya. Order now with M-Pesa before it sells out again!`,
  });
