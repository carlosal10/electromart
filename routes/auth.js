// File: server/routes/auth.js
import express from 'express';
import crypto from 'crypto';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import User from '../models/User.js';
import { requireAuth } from '../middleware/auth.js';
import { logger } from '../utils/logger.js';

const router = express.Router();

const RESET_TOKEN_TTL_MS = 60 * 60 * 1000; // 1 hour

const hashResetToken = (rawToken) =>
  crypto.createHash('sha256').update(String(rawToken)).digest('hex');

const signUserToken = (user) => {
  const role = user.role || 'user';
  const tokenVersion = user.tokenVersion || 0;
  return jwt.sign(
    { id: user._id.toString(), role, email: user.email, tokenVersion },
    env.JWT_SECRET,
    { expiresIn: '7d' }
  );
};

// Signup Route
router.post('/signup', async (req, res) => {
  try {
    const { name, email, phone, password } = req.body || {};
    if (!name?.trim() || !email?.trim() || !phone?.trim() || !password) {
      return res.status(400).json({ error: 'All fields are required' });
    }
    if (String(password).length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters' });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const normalizedPhone = String(phone).trim();

    const exists = await User.findOne({
      $or: [{ email: normalizedEmail }, { phone: normalizedPhone }],
    });
    if (exists) return res.status(409).json({ error: 'User already exists' });

    const hash = await bcrypt.hash(password, 10);
    // Always assign the default 'user' role on public signup regardless of request body.
    const user = new User({
      name: String(name).trim(),
      email: normalizedEmail,
      phone: normalizedPhone,
      password: hash,
      role: 'user',
    });
    await user.save();

    res.set('Cache-Control', 'no-store');
    return res.status(201).json({ message: 'Signup successful' });
  } catch (err) {
    logger.error({ err }, 'Error in /api/auth/signup');
    return res.status(500).json({ error: 'Signup failed' });
  }
});

// Login Route
router.post('/login', async (req, res) => {
  try {
    const { emailOrPhone, password } = req.body || {};
    if (!emailOrPhone?.trim() || !password) {
      return res.status(400).json({ error: 'Email or phone and password are required' });
    }

    const identifier = String(emailOrPhone).trim();
    const user = await User.findOne({
      $or: [{ email: identifier.toLowerCase() }, { phone: identifier }],
    });
    if (!user || !(await bcrypt.compare(password, user.password))) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    const role = user.role || 'user';
    const token = signUserToken(user);

    res.set('Cache-Control', 'no-store');
    return res.json({
      token,
      user: { id: user._id, name: user.name, email: user.email, role },
    });
  } catch (err) {
    logger.error({ err }, 'Error in /api/auth/login');
    return res.status(500).json({ error: 'Login failed' });
  }
});

// Logout Route (revokes all currently issued JWTs for the user)
router.post('/logout', requireAuth, async (req, res) => {
  try {
    await User.findByIdAndUpdate(req.user.id, { $inc: { tokenVersion: 1 } });
    res.set('Cache-Control', 'no-store');
    return res.json({ message: 'Logged out successfully' });
  } catch (err) {
    logger.error({ err }, 'Error in /api/auth/logout');
    return res.status(500).json({ error: 'Logout failed' });
  }
});

// Forgot Password Route (never reveals whether email exists)
router.post('/forgot-password', async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  if (!email) {
    return res.status(400).json({ error: 'Email is required' });
  }

  const genericMessage =
    'If an account exists for that email, password reset instructions have been issued.';

  try {
    const user = await User.findOne({ email });
    if (!user) {
      return res.json({ message: genericMessage });
    }

    const rawToken = crypto.randomBytes(32).toString('hex');
    user.resetPasswordTokenHash = hashResetToken(rawToken);
    user.resetPasswordExpiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MS);
    await user.save();

    logger.info({ userId: user._id }, 'Password reset token generated');

    const payload = { message: genericMessage };
    if (env.NODE_ENV !== 'production') {
      payload.resetToken = rawToken;
    }

    res.set('Cache-Control', 'no-store');
    return res.json(payload);
  } catch (err) {
    logger.error({ err }, 'Error in /api/auth/forgot-password');
    return res.status(500).json({ error: 'Could not process password reset request' });
  }
});

// Reset Password Route
router.post('/reset-password', async (req, res) => {
  const token = String(req.body?.token || '').trim();
  const newPassword = String(req.body?.newPassword || '');

  if (!token || newPassword.length < 6) {
    return res.status(400).json({
      error: 'A valid reset token and a new password (at least 6 characters) are required.',
    });
  }

  try {
    const tokenHash = hashResetToken(token);
    const user = await User.findOne({
      resetPasswordTokenHash: tokenHash,
      resetPasswordExpiresAt: { $gt: new Date() },
    });

    if (!user) {
      return res.status(400).json({ error: 'Invalid or expired password reset token.' });
    }

    user.password = await bcrypt.hash(newPassword, 10);
    user.resetPasswordTokenHash = undefined;
    user.resetPasswordExpiresAt = undefined;
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    await user.save();

    res.set('Cache-Control', 'no-store');
    return res.json({ message: 'Password reset successful. Please log in with your new password.' });
  } catch (err) {
    logger.error({ err }, 'Error in /api/auth/reset-password');
    return res.status(500).json({ error: 'Failed to reset password' });
  }
});

// Change Password Route (authenticated)
router.post('/change-password', requireAuth, async (req, res) => {
  const currentPassword = String(req.body?.currentPassword || '');
  const newPassword = String(req.body?.newPassword || '');

  if (!currentPassword || newPassword.length < 6) {
    return res.status(400).json({
      error: 'Current password and new password (at least 6 characters) are required.',
    });
  }

  try {
    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ error: 'User not found' });

    const matches = await bcrypt.compare(currentPassword, user.password);
    if (!matches) {
      return res.status(401).json({ error: 'Current password is incorrect.' });
    }

    user.password = await bcrypt.hash(newPassword, 10);
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    await user.save();

    const freshToken = signUserToken(user);
    res.set('Cache-Control', 'no-store');
    return res.json({ message: 'Password updated successfully.', token: freshToken });
  } catch (err) {
    logger.error({ err }, 'Error in /api/auth/change-password');
    return res.status(500).json({ error: 'Failed to change password' });
  }
});

// Me
router.get('/me', requireAuth, async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select('name email role tokenVersion');
    if (!user) return res.status(404).json({ error: 'User not found' });

    if (
      req.user.tokenVersion !== undefined &&
      user.tokenVersion !== undefined &&
      req.user.tokenVersion !== user.tokenVersion
    ) {
      return res.status(401).json({ error: 'Session has been revoked. Please log in again.' });
    }

    res.set('Cache-Control', 'no-store');
    return res.json({
      id: user._id,
      name: user.name,
      email: user.email,
      role: user.role || 'user',
    });
  } catch (err) {
    logger.error({ err }, 'Error in /api/auth/me');
    return res.status(500).json({ error: 'Could not verify session' });
  }
});

export default router;