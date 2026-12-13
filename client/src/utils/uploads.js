import { api } from './api';

export const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/avif'];
export const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

export const uploadAdminImage = async (file, folder = 'electromart/products') => {
  if (!file) {
    throw new Error('No file selected.');
  }
  if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
    throw new Error('Unsupported image format. Please use JPEG, PNG, WEBP, or AVIF.');
  }
  if (file.size > MAX_IMAGE_SIZE_BYTES) {
    throw new Error('Image exceeds the 5 MB size limit.');
  }

  const { data: sig } = await api.post('/api/uploads/signature', {
    folder,
    contentType: file.type,
    fileSize: file.size,
  });

  const formData = new FormData();
  formData.append('file', file);
  formData.append('api_key', sig.apiKey);
  formData.append('timestamp', String(sig.timestamp));
  formData.append('signature', sig.signature);
  formData.append('folder', sig.folder);
  formData.append('allowed_formats', sig.allowedFormats);

  const uploadRes = await fetch(sig.uploadUrl, {
    method: 'POST',
    body: formData,
  });

  const uploadData = await uploadRes.json().catch(() => ({}));
  if (!uploadRes.ok || !uploadData.secure_url) {
    throw new Error(uploadData?.error?.message || 'Image upload failed.');
  }

  return uploadData.secure_url;
};
