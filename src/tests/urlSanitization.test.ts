import { describe, it, expect } from 'vitest';
import { sanitizeExternalUrl, isSafeHttpUrl } from '../utils/urlSanitizer';
import { isValidUrl } from '../utils/vaultUtils';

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
});
