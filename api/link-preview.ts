import type { IncomingMessage, ServerResponse } from 'node:http';
import { get as httpsGet } from 'node:https';
import { get as httpGet } from 'node:http';
import { lookup } from 'node:dns/promises';
import ip from 'ipaddr.js';
import { Parser } from 'htmlparser2';
import { applyCorsToNodeResponse, buildCorsHeaders } from './_lib/cors.js';

const MAX_HTML_BYTES = 512 * 1024;
const REQUEST_TIMEOUT_MS = 5000;
const MAX_REDIRECTS = 3;
const CACHE_TTL_MS = 15 * 60 * 1000;
const MAX_CACHE_ENTRIES = 250;
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS = 30;

export interface LinkPreviewResponse {
  ok: boolean;
  fallback?: boolean;
  url: string;
  domain: string;
  title?: string;
  description?: string;
  image?: string;
  favicon?: string;
  siteName?: string;
  provider?: 'website' | 'youtube' | 'vimeo';
  videoId?: string;
  authorName?: string;
  blocked?: boolean;
}

const previewCache = new Map<string, { expiresAt: number; data: LinkPreviewResponse }>();
const ipRateLimits = new Map<string, number[]>();

export function clearLinkPreviewServerCache(): void {
  previewCache.clear();
  ipRateLimits.clear();
}

export function isPublicIpAddress(host: string): boolean {
  try {
    const parsed = ip.parse(host);
    return parsed.range() === 'unicast';
  } catch {
    return false;
  }
}

export function validateSafeExternalHttpUrl(rawUrl: string): URL {
  const parsed = new URL(rawUrl.trim());
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Unsupported URL protocol');
  }
  if (parsed.username || parsed.password || parsed.port) {
    throw new Error('Credentials and explicit ports are not permitted');
  }
  const hostname = parsed.hostname.toLowerCase();
  if (
    !hostname ||
    !hostname.includes('.') ||
    hostname === 'localhost' ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname.endsWith('.localhost') ||
    ip.isValid(hostname)
  ) {
    throw new Error('Destination host is restricted');
  }
  return parsed;
}

function checkRateLimit(clientIp: string): boolean {
  const now = Date.now();
  const prev = (ipRateLimits.get(clientIp) || []).filter((ts) => now - ts < RATE_LIMIT_WINDOW_MS);
  if (prev.length >= RATE_LIMIT_MAX_REQUESTS) {
    ipRateLimits.set(clientIp, prev);
    return false;
  }
  prev.push(now);
  ipRateLimits.set(clientIp, prev);
  return true;
}

function sanitizeOptionalAssetUrl(raw: string | undefined, baseUrl: URL): string | undefined {
  if (!raw) return undefined;
  try {
    const resolved = new URL(raw.trim(), baseUrl);
    if (resolved.protocol !== 'https:' && resolved.protocol !== 'http:') return undefined;
    if (ip.isValid(resolved.hostname) || resolved.hostname.endsWith('.local') || resolved.hostname.endsWith('.internal')) {
      return undefined;
    }
    return resolved.toString();
  } catch {
    return undefined;
  }
}

export function extractHtmlMetadata(html: string, pageUrl: URL): Partial<LinkPreviewResponse> {
  let inTitle = false;
  let docTitle = '';
  const meta: Record<string, string> = {};
  let faviconHref = '';
  let depthIgnored = 0;

  const parser = new Parser(
    {
      onopentag(name, attribs) {
        const tag = name.toLowerCase();
        if (tag === 'script' || tag === 'style' || tag === 'template') {
          depthIgnored++;
          return;
        }
        if (depthIgnored > 0) return;

        if (tag === 'title') {
          inTitle = true;
          return;
        }

        if (tag === 'meta') {
          const key = (attribs.property || attribs.name || '').trim().toLowerCase();
          const content = (attribs.content || '').trim();
          if (key && content && !meta[key]) {
            meta[key] = content.slice(0, 400);
          }
          return;
        }

        if (tag === 'link' && attribs.rel && attribs.href) {
          const rel = attribs.rel.toLowerCase();
          if ((rel.includes('icon') || rel === 'shortcut icon') && !faviconHref) {
            faviconHref = attribs.href.trim();
          }
        }
      },
      ontext(text) {
        if (depthIgnored === 0 && inTitle) {
          docTitle += text;
        }
      },
      onclosetag(name) {
        const tag = name.toLowerCase();
        if (tag === 'script' || tag === 'style' || tag === 'template') {
          if (depthIgnored > 0) depthIgnored--;
          return;
        }
        if (tag === 'title') {
          inTitle = false;
        }
      },
    },
    { decodeEntities: true }
  );

  parser.end(html);

  const title = (meta['og:title'] || meta['twitter:title'] || docTitle || '').replace(/\s+/g, ' ').trim();
  const description = (meta['og:description'] || meta['twitter:description'] || meta.description || '')
    .replace(/\s+/g, ' ')
    .trim();
  const image = sanitizeOptionalAssetUrl(meta['og:image'] || meta['twitter:image'], pageUrl);
  const favicon =
    sanitizeOptionalAssetUrl(faviconHref, pageUrl) || `${pageUrl.origin}/favicon.ico`;
  const siteName = (meta['og:site_name'] || '').trim() || undefined;

  return {
    title: title ? title.slice(0, 180) : undefined,
    description: description ? description.slice(0, 260) : undefined,
    image,
    favicon,
    siteName,
  };
}

function detectVideoProvider(url: URL): { provider: 'youtube' | 'vimeo' | 'website'; videoId?: string } {
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com' || host === 'youtu.be') {
    if (host === 'youtu.be') {
      const id = url.pathname.split('/').filter(Boolean)[0];
      return { provider: 'youtube', videoId: id };
    }
    const v = url.searchParams.get('v');
    if (v) return { provider: 'youtube', videoId: v };
    const parts = url.pathname.split('/').filter(Boolean);
    if ((parts[0] === 'shorts' || parts[0] === 'embed' || parts[0] === 'live') && parts[1]) {
      return { provider: 'youtube', videoId: parts[1] };
    }
    return { provider: 'youtube' };
  }
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const id = url.pathname.split('/').filter(Boolean).find((seg) => /^\d+$/.test(seg));
    return { provider: 'vimeo', videoId: id };
  }
  return { provider: 'website' };
}

async function fetchSafeRemoteDocument(
  url: URL,
  signal: AbortSignal,
  depth = 0
): Promise<{ finalUrl: URL; html: string; contentType: string }> {
  if (depth > MAX_REDIRECTS) throw new Error('Too many redirects');

  const resolved = await lookup(url.hostname, { all: true });
  if (!resolved.length || !resolved.every((addr) => isPublicIpAddress(addr.address))) {
    throw new Error('Blocked non-public destination');
  }

  const requester = url.protocol === 'https:' ? httpsGet : httpGet;
  const pinnedAddress = resolved[0];

  const res = await new Promise<IncomingMessage>((resolve, reject) => {
    const req = requester(
      url,
      {
        signal,
        agent: false,
        family: pinnedAddress.family === 6 ? 6 : 4,
        lookup: (_host, _opts, cb) => cb(null, pinnedAddress.address, pinnedAddress.family === 6 ? 6 : 4),
        headers: {
          'User-Agent': 'OrbitLinkPreview/1.0 (+https://lets-do-it-cr4w.vercel.app)',
          Accept: 'text/html,application/xhtml+xml,application/json;q=0.9',
        },
      },
      resolve
    );
    req.on('error', reject);
  });

  const status = res.statusCode || 0;
  if (status >= 300 && status < 400 && res.headers.location) {
    res.destroy();
    const nextUrl = validateSafeExternalHttpUrl(new URL(res.headers.location, url).href);
    return fetchSafeRemoteDocument(nextUrl, signal, depth + 1);
  }

  const contentType = (res.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
  if (status !== 200 || (contentType !== 'text/html' && contentType !== 'application/xhtml+xml' && contentType !== 'application/json')) {
    res.destroy();
    throw new Error(`Unsupported status or content type (${status})`);
  }

  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of res) {
    total += chunk.length;
    if (total > MAX_HTML_BYTES) {
      res.destroy();
      break;
    }
    chunks.push(chunk);
  }

  return {
    finalUrl: url,
    html: Buffer.concat(chunks).toString('utf8'),
    contentType,
  };
}

export async function resolveServerLinkPreview(rawUrl: string): Promise<LinkPreviewResponse> {
  const safeUrl = validateSafeExternalHttpUrl(rawUrl);
  const canonicalUrl = safeUrl.toString();
  const domain = safeUrl.hostname.replace(/^www\./, '');
  const now = Date.now();

  const cached = previewCache.get(canonicalUrl);
  if (cached && cached.expiresAt > now) {
    return cached.data;
  }

  const videoInfo = detectVideoProvider(safeUrl);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    if (videoInfo.provider === 'youtube' && videoInfo.videoId) {
      try {
        const oembedUrl = new URL(
          `https://www.youtube.com/oembed?url=${encodeURIComponent(canonicalUrl)}&format=json`
        );
        const oembedRes = await fetchSafeRemoteDocument(oembedUrl, controller.signal);
        if (oembedRes.contentType === 'application/json') {
          const parsed = JSON.parse(oembedRes.html) as Record<string, unknown>;
          const result: LinkPreviewResponse = {
            ok: true,
            url: canonicalUrl,
            domain,
            provider: 'youtube',
            videoId: videoInfo.videoId,
            title: typeof parsed.title === 'string' ? parsed.title.slice(0, 180) : undefined,
            authorName: typeof parsed.author_name === 'string' ? parsed.author_name.slice(0, 100) : undefined,
            image:
              typeof parsed.thumbnail_url === 'string'
                ? sanitizeOptionalAssetUrl(parsed.thumbnail_url, safeUrl)
                : `https://i.ytimg.com/vi/${videoInfo.videoId}/hqdefault.jpg`,
            favicon: 'https://www.youtube.com/favicon.ico',
            siteName: 'YouTube',
          };
          saveToCache(canonicalUrl, result, now);
          return result;
        }
      } catch {
        // Fallback to standard HTML/ID metadata below
      }
    }

    const doc = await fetchSafeRemoteDocument(safeUrl, controller.signal);
    const meta = doc.contentType === 'application/json' ? {} : extractHtmlMetadata(doc.html, doc.finalUrl);
    const result: LinkPreviewResponse = {
      ok: true,
      url: canonicalUrl,
      domain,
      provider: videoInfo.provider,
      videoId: videoInfo.videoId,
      title: meta.title,
      description: meta.description,
      image:
        meta.image ||
        (videoInfo.provider === 'youtube' && videoInfo.videoId
          ? `https://i.ytimg.com/vi/${videoInfo.videoId}/hqdefault.jpg`
          : undefined),
      favicon: meta.favicon,
      siteName: meta.siteName,
    };
    saveToCache(canonicalUrl, result, now);
    return result;
  } catch {
    const fallback: LinkPreviewResponse = {
      ok: false,
      fallback: true,
      url: canonicalUrl,
      domain,
      provider: videoInfo.provider,
      videoId: videoInfo.videoId,
      image:
        videoInfo.provider === 'youtube' && videoInfo.videoId
          ? `https://i.ytimg.com/vi/${videoInfo.videoId}/hqdefault.jpg`
          : undefined,
      blocked: true,
    };
    return fallback;
  } finally {
    clearTimeout(timer);
  }
}

function saveToCache(key: string, data: LinkPreviewResponse, now: number): void {
  if (previewCache.size >= MAX_CACHE_ENTRIES) {
    const firstKey = previewCache.keys().next().value;
    if (firstKey !== undefined) previewCache.delete(firstKey);
  }
  previewCache.set(key, { expiresAt: now + CACHE_TTL_MS, data });
}

export async function handleHttpLinkPreviewRequest(
  method: string | undefined,
  query: Record<string, string | undefined>,
  headers: Record<string, string | string[] | undefined>,
  remoteIp?: string
): Promise<{ status: number; headers: Record<string, string>; body: unknown }> {
  const { isDisallowedOrigin, corsHeaders } = buildCorsHeaders(headers, 'GET, OPTIONS');

  if (method === 'OPTIONS') {
    if (isDisallowedOrigin) {
      return { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' }, body: { error: 'Origin not allowed' } };
    }
    return { status: 204, headers: corsHeaders, body: null };
  }

  if (isDisallowedOrigin) {
    return { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' }, body: { error: 'Origin not allowed' } };
  }

  if (method !== 'GET') {
    return { status: 405, headers: { ...corsHeaders, 'Content-Type': 'application/json' }, body: { error: 'Method not allowed' } };
  }

  const clientKey = (remoteIp || 'unknown').slice(0, 64);
  if (!checkRateLimit(clientKey)) {
    return {
      status: 429,
      headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Retry-After': '60' },
      body: { error: 'Too many preview requests. Please wait a minute.' },
    };
  }

  const targetUrl = query.url || '';
  if (!targetUrl) {
    return { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' }, body: { error: 'Missing url parameter' } };
  }

  try {
    const result = await resolveServerLinkPreview(targetUrl);
    return {
      status: 200,
      headers: {
        ...corsHeaders,
        'Content-Type': 'application/json',
        'Cache-Control': 'private, max-age=300, stale-while-revalidate=600',
      },
      body: result,
    };
  } catch {
    return {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      body: { error: 'Invalid or restricted URL' },
    };
  }
}

export default async function handler(
  req: IncomingMessage & { query?: Record<string, string | string[] | undefined>; socket?: { remoteAddress?: string } },
  res: ServerResponse
) {
  if (!applyCorsToNodeResponse(req as never, res as never, 'GET, OPTIONS')) return;
  const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
  const rawUrl = reqUrl.searchParams.get('url') || undefined;
  const response = await handleHttpLinkPreviewRequest(
    req.method,
    { url: rawUrl },
    req.headers,
    req.socket?.remoteAddress
  );
  for (const [k, v] of Object.entries(response.headers)) {
    res.setHeader(k, v);
  }
  res.statusCode = response.status;
  if (response.body === null) {
    res.end();
    return;
  }
  res.end(JSON.stringify(response.body));
}
