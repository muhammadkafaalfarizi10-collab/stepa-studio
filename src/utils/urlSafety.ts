const SAFE_RASTER_DATA_IMAGE = /^data:image\/(?:jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/i;

/**
 * Validates external URLs for anchor links (href).
 * Allows only https:// URLs to block javascript:, data:, vbscript:, and insecure schemes.
 */
export function sanitizeExternalUrl(rawUrl: string | undefined | null, fallback = '#'): string {
  const trimmed = (rawUrl ?? '').trim();
  if (!trimmed) return fallback;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return fallback;
  } catch {
    return fallback;
  }
}

/**
 * Validates image URLs for <img src>.
 * Allows same-origin absolute paths (/assets/...), https:// URLs, and safe raster base64 data URLs.
 * Explicitly blocks svg+xml data URLs and protocol-relative (//) URLs.
 */
export function sanitizeImageUrl(rawUrl: string | undefined | null, fallback = ''): string {
  const trimmed = (rawUrl ?? '').trim();
  if (!trimmed) return fallback;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }
  if (SAFE_RASTER_DATA_IMAGE.test(trimmed)) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return fallback;
  } catch {
    return fallback;
  }
}

/**
 * Builds a safe WhatsApp link from digits only.
 */
export function buildSafeWhatsAppUrl(phoneRaw: string, message?: string): string {
  const trimmed = (phoneRaw ?? '').trim();
  if (!/^[\d\s+\-()]+$/.test(trimmed)) return '#';
  const cleanDigits = trimmed.replace(/\D/g, '');
  if (cleanDigits.length < 8 || cleanDigits.length > 15) return '#';
  const base = `https://wa.me/${cleanDigits}`;
  return message ? `${base}?text=${encodeURIComponent(message)}` : base;
}

/**
 * Sanitizes a user-editable URL field when saving settings, keeping the fallback if invalid.
 */
export function isValidHttpsUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === 'https:' && parsed.hostname.length > 0;
  } catch {
    return false;
  }
}
