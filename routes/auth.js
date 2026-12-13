// File: server/routes/auth.js
import express from 'express';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import User from '../models/User.js';
import { requireAuth } from '../middleware/auth.js';
import { logger } from '../utils/logger.js';

const router = express.Router();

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
    const token = jwt.sign(
      { id: user._id.toString(), role, email: user.email },
      env.JWT_SECRET,
      { expiresIn: '7d' }
    );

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

// Me
router.get('/me', requireAuth, async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select('name email role');
    if (!user) return res.status(404).json({ error: 'User not found' });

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