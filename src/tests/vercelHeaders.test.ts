import { describe, it, expect } from 'vitest';
import vercelConfig from '../../vercel.json';
import indexHtml from '../../index.html?raw';

interface VercelConfig {
  rewrites?: { source: string; destination: string }[];
  headers?: { source: string; headers: { key: string; value: string }[] }[];
}

function parseCspDirectives(csp: string): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const part of csp.split(';')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const [name, ...sources] = trimmed.split(/\s+/);
    if (name) {
      map.set(name.toLowerCase(), sources);
    }
  }
  return map;
}

describe('Vercel Security Headers, HSTS, Permissions-Policy & CSP', () => {
  const config = vercelConfig as VercelConfig;

  const globalHeaders =
    config.headers?.find((h) => h.source === '/(.*)')?.headers ?? [];
  const headerMap = new Map(
    globalHeaders.map((h) => [h.key.toLowerCase(), h.value])
  );

  it('preserves SPA rewrite rule cleanly', () => {
    expect(config.rewrites).toEqual([
      {
        source: '/((?!api/.*).*)',
        destination: '/index.html',
      },
    ]);
  });

  it('includes baseline security headers, HSTS, and Permissions-Policy', () => {
    expect(headerMap.get('x-content-type-options')).toBe('nosniff');
    expect(headerMap.get('x-frame-options')).toBe('DENY');
    expect(headerMap.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
    expect(headerMap.get('strict-transport-security')).toBe(
      'max-age=63072000; includeSubDomains; preload'
    );
    expect(headerMap.get('permissions-policy')).toBe(
      'camera=(), microphone=(self), geolocation=(self)'
    );
  });

  it('enforces strict script-src, frame-ancestors, and allows Supabase, Open-Meteo, Google Fonts, and images', () => {
    const csp = headerMap.get('content-security-policy');
    expect(csp).toBeTruthy();

    const directives = parseCspDirectives(csp!);

    expect(directives.get('default-src')).toEqual(["'self'"]);
    expect(directives.get('script-src')).toEqual(["'self'"]);
    expect(directives.get('script-src')).not.toContain("'unsafe-inline'");
    expect(directives.get('script-src')).not.toContain("'unsafe-eval'");

    expect(directives.get('frame-ancestors')).toEqual(["'none'"]);
    expect(directives.get('object-src')).toEqual(["'none'"]);
    expect(directives.get('base-uri')).toEqual(["'self'"]);

    expect(directives.get('style-src')).toEqual(
      expect.arrayContaining(["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'])
    );
    expect(directives.get('font-src')).toEqual(
      expect.arrayContaining(["'self'", 'https://fonts.gstatic.com'])
    );
    expect(directives.get('img-src')).toEqual(
      expect.arrayContaining(["'self'", 'data:', 'blob:', 'https://*.supabase.co'])
    );
    expect(directives.get('connect-src')).toEqual(
      expect.arrayContaining([
        "'self'",
        'https://*.supabase.co',
        'wss://*.supabase.co',
        'https://api.open-meteo.com',
      ])
    );
  });

  it('contains zero inline script blocks in index.html that script-src self would block', () => {
    const inlineScriptPattern = /<script(?![^>]*\bsrc\s*=)[^>]*>/i;
    expect(inlineScriptPattern.test(indexHtml)).toBe(false);
  });
});
