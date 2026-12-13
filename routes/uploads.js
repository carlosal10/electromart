import express from 'express';
import { v2 as cloudinary } from 'cloudinary';

import { requireAuth, requireRole } from '../middleware/auth.js';

const router = express.Router();

export const ALLOWED_FOLDERS = ['electromart/products', 'electromart/banners'];
export const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/avif'];
export const ALLOWED_FORMATS = 'jpg,jpeg,png,webp,avif';
export const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

// POST /api/uploads/signature - issue a short-lived signed Cloudinary upload signature for admins
router.post('/signature', requireAuth, requireRole('admin'), (req, res) => {
  const { folder = 'electromart/products', contentType, fileSize } = req.body || {};

  if (!ALLOWED_FOLDERS.includes(folder)) {
    return res.status(400).json({ error: 'Invalid upload destination folder.' });
  }

  if (contentType !== undefined && !ALLOWED_MIME_TYPES.includes(String(contentType).toLowerCase())) {
    return res.status(400).json({
      error: 'Unsupported image format. Allowed types: JPEG, PNG, WEBP, AVIF.',
    });
  }

  if (fileSize !== undefined) {
    const numericSize = Number(fileSize);
    if (!Number.isFinite(numericSize) || numericSize <= 0 || numericSize > MAX_FILE_SIZE_BYTES) {
      return res.status(400).json({
        error: 'Image size must be greater than 0 and at most 5 MB.',
      });
    }
  }

  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;

  if (!cloudName || !apiKey || !apiSecret) {
    return res.status(503).json({ error: 'Image upload service is not configured.' });
  }

  const timestamp = Math.floor(Date.now() / 1000);
  const paramsToSign = {
    allowed_formats: ALLOWED_FORMATS,
    folder,
    timestamp,
  };

  const signature = cloudinary.utils.api_sign_request(paramsToSign, apiSecret);

  return res.json({
    signature,
    timestamp,
    folder,
    allowedFormats: ALLOWED_FORMATS,
    cloudName,
    apiKey,
    uploadUrl: `https://api.cloudinary.com/v1_1/${cloudName}/image/upload`,
    maxFileSizeBytes: MAX_FILE_SIZE_BYTES,
  });
});

export default router;
