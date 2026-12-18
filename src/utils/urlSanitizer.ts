/**
 * Validates and sanitizes external URLs to protect against XSS and unsafe schemes
 * (e.g., javascript:, data:, vbscript:, file:).
 *
 * Accepts only explicit http: and https: URLs with a non-empty hostname.
 * Returns the sanitized canonical URL string, or null if invalid or unsafe.
 */
export function sanitizeExternalUrl(rawUrl?: string | null): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;

  // Strip ASCII control characters (including embedded tabs/newlines/nulls) before parsing
  // eslint-disable-next-line no-control-regex
  const cleaned = rawUrl.replace(/[\u0000-\u001F\u007F]/g, '').trim();
  if (!cleaned) return null;

  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    if (!parsed.hostname) {
      return null;
    }
    return parsed.href;
  } catch {
    return null;
  }
}

/**
 * Convenience boolean check matching `sanitizeExternalUrl(...) !== null`.
 */
export function isSafeHttpUrl(rawUrl?: string | null): boolean {
  return sanitizeExternalUrl(rawUrl) !== null;
}

const SAFE_DATA_IMAGE_REGEX = /^data:image\/(?:png|jpe?g|webp|gif|avif);base64,[A-Za-z0-9+/=]+$/i;

/**
 * Validates and sanitizes image/media URLs: accepts explicit http:/https: URLs,
 * same-origin blob: object URLs, or strictly raster base64 data:image URIs.
 * Explicitly blocks javascript:, vbscript:, data:text/html, and data:image/svg+xml.
 */
export function sanitizeMediaUrl(rawUrl?: string | null): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  // eslint-disable-next-line no-control-regex
  const cleaned = rawUrl.replace(/[\u0000-\u001F\u007F]/g, '').trim();
  if (!cleaned) return null;

  if (cleaned.startsWith('blob:')) {
    try {
      const parsed = new URL(cleaned);
      return parsed.protocol === 'blob:' ? cleaned : null;
    } catch {
      return null;
    }
  }

  if (SAFE_DATA_IMAGE_REGEX.test(cleaned)) {
    return cleaned;
  }

  return sanitizeExternalUrl(cleaned);
}
