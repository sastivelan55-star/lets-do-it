import { describe, it, expect } from 'vitest';
import { sanitizeExternalUrl, isSafeHttpUrl, sanitizeMediaUrl } from '../utils/urlSanitizer';
import { isValidUrl, extractYouTubeVideoId } from '../utils/vaultUtils';

describe('sanitizeExternalUrl & isSafeHttpUrl', () => {
  it('accepts valid https and http URLs', () => {
    expect(sanitizeExternalUrl('https://example.com/news/story?id=42#top')).toBe(
      'https://example.com/news/story?id=42#top',
    );
    expect(sanitizeExternalUrl('http://localhost:5173/dashboard')).toBe(
      'http://localhost:5173/dashboard',
    );
    expect(sanitizeExternalUrl('  HTTPS://GitHub.com/owner/repo  ')).toBe(
      'https://github.com/owner/repo',
    );
    expect(isSafeHttpUrl('https://supabase.com')).toBe(true);
  });

  it('rejects javascript:, data:, vbscript:, file:, blob:, and mailto: schemes', () => {
    const unsafeUrls = [
      'javascript:alert(1)',
      'JavaScript:alert(document.cookie)',
      '   javascript:void(0)',
      'java\tscript:alert(1)',
      'java\nscript:alert(1)',
      '\u0001javascript:alert(1)',
      'java\u0000script:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      'vbscript:msgbox(1)',
      'file:///etc/passwd',
      'file:///C:/Windows/win.ini',
      'blob:https://example.com/1234-5678',
      'mailto:security@example.com',
    ];

    for (const url of unsafeUrls) {
      expect(sanitizeExternalUrl(url)).toBeNull();
      expect(isSafeHttpUrl(url)).toBe(false);
    }
  });

  it('rejects empty, nullish, relative, protocol-relative, and malformed URLs', () => {
    const invalidInputs: Array<string | null | undefined> = [
      null,
      undefined,
      '',
      '   ',
      '/relative/path',
      '//evil.example.com/phish',
      'example.com',
      'http://',
      'https://',
      'not a valid url',
    ];

    for (const input of invalidInputs) {
      expect(sanitizeExternalUrl(input)).toBeNull();
      expect(isSafeHttpUrl(input)).toBe(false);
    }
  });

  it('hardens vault isValidUrl against control-character obfuscated schemes', () => {
    expect(isValidUrl('https://react.dev/reference')).toBe(true);
    expect(isValidUrl('java\tscript:alert(1)')).toBe(false);
    expect(isValidUrl('\u0001javascript:alert(1)')).toBe(false);
  });

  it('sanitizeMediaUrl allows safe raster/http/blob images and blocks SVG/HTML/JS XSS vectors', () => {
    expect(sanitizeMediaUrl('https://cdn.example.com/thumb.webp')).toBe('https://cdn.example.com/thumb.webp');
    expect(sanitizeMediaUrl('blob:https://lets-do-it-cr4w.vercel.app/img-1')).toBe(
      'blob:https://lets-do-it-cr4w.vercel.app/img-1'
    );
    expect(sanitizeMediaUrl('data:image/png;base64,iVBORw0KGgo=')).toBe('data:image/png;base64,iVBORw0KGgo=');

    expect(sanitizeMediaUrl('javascript:alert(1)')).toBeNull();
    expect(sanitizeMediaUrl('data:text/html,<script>alert(1)</script>')).toBeNull();
    expect(sanitizeMediaUrl('data:image/svg+xml,<svg onload=alert(1)>')).toBeNull();
    expect(sanitizeMediaUrl('data:image/svg+xml;base64,PHN2Zz4=')).toBeNull();
  });

  it('extractYouTubeVideoId validates strict 11-char alphanumeric IDs', () => {
    expect(extractYouTubeVideoId('https://www.youtube.com/watch?v=jfKfPfyJRdk')).toBe('jfKfPfyJRdk');
    expect(extractYouTubeVideoId('https://youtu.be/dQw4w9WgXcQ?t=10')).toBe('dQw4w9WgXcQ');
    expect(extractYouTubeVideoId('https://youtube.com/watch?v=abc/../../../bad')).toBeNull();
  });
});
