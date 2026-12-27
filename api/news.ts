// Vercel Serverless Function: Live Multi-Source RSS News Aggregator
// Fetches and parses live RSS feeds strictly from a hardcoded server-side allowlist.

import { database, readPage, runNews, collect } from '../server/news/engine.js';
import { providers, normalizeUrl } from '../server/news/providers.js';

let fallback: Promise<{records:Awaited<ReturnType<typeof collect>>['records']; fetchedAt:string}> | undefined;
let retryAt = 0;

export interface RssFeedSource {
  readonly source: string;
  readonly category: string;
  readonly url: string;
}

export const ALLOWED_RSS_FEEDS: ReadonlyArray<RssFeedSource> = Object.freeze([
  Object.freeze({ source: 'The Hindu', category: 'India', url: 'https://www.thehindu.com/news/national/feeder/default.rss' }),
  Object.freeze({ source: 'The Hindu TN', category: 'Local', url: 'https://www.thehindu.com/news/cities/chennai/feeder/default.rss' }),
  Object.freeze({ source: 'NDTV', category: 'India', url: 'https://feeds.feedburner.com/ndtvnews-top-stories' }),
  Object.freeze({ source: 'Times of India', category: 'National', url: 'https://timesofindia.indiatimes.com/rssfeedstopstories.cms' }),
  Object.freeze({ source: 'TechCrunch', category: 'Technology', url: 'https://techcrunch.com/feed/' }),
  Object.freeze({ source: 'BBC News', category: 'World', url: 'https://feeds.bbci.co.uk/news/world/rss.xml' }),
  Object.freeze({ source: 'Al Jazeera', category: 'World', url: 'https://www.aljazeera.com/xml/rss/all.xml' }),
  Object.freeze({ source: 'BBC Sport', category: 'Sports', url: 'https://feeds.bbci.co.uk/sport/rss.xml' }),
]);

const ALLOWED_RSS_FEED_MAP = new Map<string, RssFeedSource>(
  ALLOWED_RSS_FEEDS.map((feed) => [feed.url, feed])
);

const DISALLOWED_URL_QUERY_KEYS = new Set([
  'url',
  'feed',
  'feedurl',
  'feed_url',
  'rss',
  'rssurl',
  'rss_url',
  'href',
  'src',
  'sourceurl',
  'source_url',
  'target',
  'endpoint',
  'uri',
  'link',
  'redirect',
  'dest',
  'destination',
]);

const MAX_QUERY_PARAM_LENGTH = 200;
export const MAX_NEWS_QUERY_KEYS = 12;
export const MAX_NEWS_REQUEST_BYTES = 16_384;
export const MAX_RSS_RESPONSE_CHARS = 1_500_000;
const NEWS_RATE_LIMIT_MAX = 30;
const NEWS_RATE_LIMIT_WINDOW_MS = 60_000;
const newsRateLimitStore = new Map<string, { count: number; resetAt: number }>();

export const NEWS_CACHE_TTL_MS = 120_000;
const newsResponseCache = new Map<string, { cachedAt: number; payload: { count: number; fetchedAt: string; articles: LiveNewsArticle[] } }>();

export function resetNewsCache(): void {
  newsResponseCache.clear();
}

export function resetNewsRateLimits(): void {
  newsRateLimitStore.clear();
}

export function checkNewsRateLimit(
  ipKey: string,
  now = Date.now()
): { allowed: boolean; limit: number; remaining: number; resetAt: number; retryAfterSeconds: number } {
  if (newsRateLimitStore.size > 1000) {
    for (const [k, bucket] of newsRateLimitStore.entries()) {
      if (bucket.resetAt <= now) newsRateLimitStore.delete(k);
    }
  }
  let bucket = newsRateLimitStore.get(ipKey);
  if (!bucket || bucket.resetAt <= now) {
    bucket = { count: 0, resetAt: now + NEWS_RATE_LIMIT_WINDOW_MS };
    newsRateLimitStore.set(ipKey, bucket);
  }
  if (bucket.count >= NEWS_RATE_LIMIT_MAX) {
    return {
      allowed: false,
      limit: NEWS_RATE_LIMIT_MAX,
      remaining: 0,
      resetAt: bucket.resetAt,
      retryAfterSeconds: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)),
    };
  }
  bucket.count += 1;
  return {
    allowed: true,
    limit: NEWS_RATE_LIMIT_MAX,
    remaining: Math.max(0, NEWS_RATE_LIMIT_MAX - bucket.count),
    resetAt: bucket.resetAt,
    retryAfterSeconds: 0,
  };
}

import { buildCorsHeaders, resolveAllowedCorsOrigin } from './_lib/cors.js';

export { resolveAllowedCorsOrigin };

export interface LiveNewsArticle {
  id: string;
  title: string;
  description: string;
  url: string;
  source: string;
  category: string;
  published_at: string;
  fetched_at: string;
  image_url?: string;
}

/**
 * Verifies that a feed URL matches an exact entry on the hardcoded server-side allowlist
 * and uses HTTPS. Returns the canonical hardcoded URL or null.
 */
export function resolveAllowedFeedUrl(candidateUrl: string): string | null {
  if (!candidateUrl || typeof candidateUrl !== 'string') return null;
  const allowlisted = ALLOWED_RSS_FEED_MAP.get(candidateUrl);
  if (!allowlisted) return null;

  try {
    const parsed = new URL(allowlisted.url);
    if (parsed.protocol !== 'https:' || !parsed.hostname) return null;
    return allowlisted.url;
  } catch {
    return null;
  }
}

/**
 * Detects attempts to pass arbitrary custom URLs via query parameters.
 */
export function hasDisallowedUrlParam(query: Record<string, unknown> | undefined): boolean {
  if (!query || typeof query !== 'object') return false;
  for (const key of Object.keys(query)) {
    if (DISALLOWED_URL_QUERY_KEYS.has(key.trim().toLowerCase())) {
      return true;
    }
  }
  return false;
}

export function resolveAllowedFeeds(categoryFilter: string): ReadonlyArray<RssFeedSource> {
  const normalized = categoryFilter.trim().toLowerCase();
  if (!normalized || normalized === 'all' || normalized === 'home' || normalized === 'for you') {
    return ALLOWED_RSS_FEEDS;
  }
  const filtered = ALLOWED_RSS_FEEDS.filter((f) => f.category.toLowerCase() === normalized);
  return filtered.length > 0 ? filtered : ALLOWED_RSS_FEEDS;
}

function sanitizeHttpUrl(rawUrl?: string): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  // eslint-disable-next-line no-control-regex
  const cleaned = rawUrl.replace(/[\u0000-\u001F\u007F]/g, '').trim();
  if (!cleaned) return null;
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (!parsed.hostname) return null;
    return parsed.href;
  } catch {
    return null;
  }
}

function encodeArticleIdHash(input: string): string {
  try {
    const bytes = new TextEncoder().encode(input);
    let binary = '';
    for (let i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary).replace(/[^a-zA-Z0-9]/g, '').slice(0, 16);
  } catch {
    return input.replace(/[^a-zA-Z0-9]/g, '').slice(0, 16) || 'item';
  }
}

function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractTag(block: string, tag: string): string {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, 'i');
  const m = block.match(re);
  return m ? decodeXmlEntities(m[1]) : '';
}

function extractImageUrl(block: string): string | undefined {
  const mediaMatch = block.match(/<(?:media:content|media:thumbnail|enclosure)[^>]+url=["']([^"']+)["']/i);
  const candidate = mediaMatch?.[1] || block.match(/<img[^>]+src=["']([^"']+)["']/i)?.[1];
  return sanitizeHttpUrl(candidate) ?? undefined;
}

function parseRssItems(xml: string, feed: RssFeedSource, fetchedAt: string): LiveNewsArticle[] {
  const items: LiveNewsArticle[] = [];
  const itemMatches = xml.match(/<item\b[\s\S]*?<\/item>/gi) || [];

  for (const block of itemMatches.slice(0, 15)) {
    const title = extractTag(block, 'title');
    const rawUrl = extractTag(block, 'link') || extractTag(block, 'guid');
    const safeUrl = sanitizeHttpUrl(rawUrl);
    if (!title || !safeUrl) continue;

    const description = extractTag(block, 'description') || extractTag(block, 'summary') || title;
    const pubRaw = extractTag(block, 'pubDate') || extractTag(block, 'dc:date');
    const parsedTime = Date.parse(pubRaw);
    const publishedAt = Number.isNaN(parsedTime) ? '' : new Date(parsedTime).toISOString();

    items.push({
      id: `rss-${feed.source.toLowerCase().replace(/\s+/g, '-')}-${encodeArticleIdHash(safeUrl)}`,
      title,
      description: description.slice(0, 260),
      url: safeUrl,
      source: feed.source,
      category: feed.category,
      published_at: publishedAt,
      fetched_at: fetchedAt,
      image_url: extractImageUrl(block),
    });
  }

  return items;
}

export async function handleHttpNewsRequest(
  method: string | undefined,
  query: Record<string, unknown> | undefined,
  headers?: Record<string, string | string[] | undefined>,
  remoteIp?: string
): Promise<{
  status: number;
  headers: Record<string, string>;
  body: Record<string, unknown> | null;
}> {
  const { isDisallowedOrigin, corsHeaders } = buildCorsHeaders(headers, 'GET, POST, OPTIONS');
  const requestId =
    (Array.isArray(headers?.['x-request-id']) ? headers?.['x-request-id'][0] : headers?.['x-request-id']) ||
    `req_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const startedAt = Date.now();

  const baseHeaders: Record<string, string> = {
    ...corsHeaders,
    'X-Request-Id': requestId,
  };

  if (method === 'OPTIONS') {
    return { status: 204, headers: baseHeaders, body: null };
  }

  if (isDisallowedOrigin) {
    return {
      status: 403,
      headers: { ...baseHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      body: { error: 'Forbidden: origin not allowed by CORS policy.' },
    };
  }

  if (method === 'POST' && query?.sync === '1') {
    const token = headers?.['x-news-token'];
    const responseHeaders = { ...baseHeaders, 'Cache-Control': 'no-store' };
    if (typeof token !== 'string' || !/^[a-f0-9-]{36}$/.test(token)) {
      return { status: 403, headers: responseHeaders, body: null };
    }
    const rpc = database(token);
    if (!rpc) return { status: 503, headers: responseHeaders, body: null };
    const result = await runNews(rpc, token);
    return { status: result.status, headers: responseHeaders, body: result };
  }
  if (method !== 'GET') {
    return {
      status: 405,
      headers: { ...baseHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      body: { error: 'Method not allowed' },
    };
  }

  const rawContentLength = Array.isArray(headers?.['content-length'])
    ? headers['content-length'][0]
    : headers?.['content-length'];
  if (rawContentLength !== undefined) {
    const parsedLength = Number(rawContentLength);
    if (!Number.isFinite(parsedLength) || parsedLength < 0 || parsedLength > MAX_NEWS_REQUEST_BYTES) {
      return {
        status: 413,
        headers: { ...baseHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
        body: { error: `Payload too large: request exceeds ${MAX_NEWS_REQUEST_BYTES} bytes.` },
      };
    }
  }

  if (query && typeof query === 'object' && Object.keys(query).length > MAX_NEWS_QUERY_KEYS) {
    return {
      status: 400,
      headers: { ...baseHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      body: { error: `Too many query parameters: maximum ${MAX_NEWS_QUERY_KEYS} allowed.` },
    };
  }

  const forwarded = headers?.['x-forwarded-for'];
  const forwardedIp = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  const clientIp = (forwardedIp?.split(',')[0] || remoteIp || 'unknown').trim();
  const rateResult = checkNewsRateLimit(`news:${clientIp}`);
  const rateHeaders: Record<string, string> = {
    ...baseHeaders,
    'X-RateLimit-Limit': String(rateResult.limit),
    'X-RateLimit-Remaining': String(rateResult.remaining),
    'X-RateLimit-Reset': String(Math.ceil(rateResult.resetAt / 1000)),
  };
  if (!rateResult.allowed) {
    return {
      status: 429,
      headers: {
        ...rateHeaders,
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
        'Retry-After': String(rateResult.retryAfterSeconds),
      },
      body: {
        error: `Too Many Requests: exceeded ${rateResult.limit} requests/minute. Retry in ${rateResult.retryAfterSeconds}s.`,
      },
    };
  }

  if (hasDisallowedUrlParam(query)) {
    return {
      status: 400,
      headers: { ...baseHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      body: { error: 'Custom feed URLs are not permitted.' },
    };
  }

  const rawCategory = String(query?.category || '').trim();
  const rawSearch = String(query?.q || query?.search || '').trim();
  if (rawCategory.length > MAX_QUERY_PARAM_LENGTH || rawSearch.length > MAX_QUERY_PARAM_LENGTH) {
    return {
      status: 400,
      headers: { ...baseHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      body: { error: 'Query parameter exceeds allowed length.' },
    };
  }

  const categoryFilter = rawCategory.toLowerCase();
  const queryFilter = rawSearch.toLowerCase();
  if (query?.stream === '1' || process.env.VERCEL === '1') {
    const pageHeaders = { ...baseHeaders, 'Cache-Control': 'public, max-age=10, s-maxage=30, stale-while-revalidate=120' };
    const rpc = database();
    if (rpc) {
      try {
        const page = await readPage(rpc, String(query?.since || '0'), String(query?.cursor || ''));
        if (page.fetchedAt) {
          const articles = page.articles.filter(a =>
            (!categoryFilter || categoryFilter === 'all' || a.category.toLowerCase() === categoryFilter) &&
            (!queryFilter || [a.title,a.source,a.description,a.location].join(' ').toLowerCase().includes(queryFilter)));
          return { status: 200, headers: pageHeaders, body: { ...page, articles, count: articles.length, scheduled: true } };
        }
      } catch (error) {
        if (error instanceof RangeError) return { status: 400, headers: baseHeaders, body: null };
        console.warn('News store unavailable');
      }
    }
    // During provisioning, never multiply credentialed requests by reader count.
    if (!fallback || Date.now() >= retryAt) {
      retryAt = Date.now() + 300000;
      fallback = collect(providers({}).filter(p => !p.daily && p.format !== 'gdelt'), {})
        .then(({records})=>({records,fetchedAt:new Date().toISOString()}));
    }
    const { records, fetchedAt } = await fallback;
    if (!records.length) return { status: 503, headers: baseHeaders, body: null };
    const articles = records.filter(a => (!categoryFilter || categoryFilter === 'all' || a.category.toLowerCase() === categoryFilter)
      && (!queryFilter || [a.title,a.source,a.description,a.location].join(' ').toLowerCase().includes(queryFilter)));
    return { status: 200, headers: pageHeaders, body: { articles, count: articles.length, scheduled: false,
      fetchedAt, revision: 0, next: null } };
  }
  const cacheKey = `${categoryFilter || 'all'}:${queryFilter}`;
  const nowMs = Date.now();
  const cachedEntry = newsResponseCache.get(cacheKey);
  if (cachedEntry && nowMs - cachedEntry.cachedAt < NEWS_CACHE_TTL_MS) {
    return {
      status: 200,
      headers: {
        ...baseHeaders,
        'Content-Type': 'application/json',
        'Cache-Control': 'public, max-age=60, s-maxage=300, stale-while-revalidate=600',
        'X-Cache': 'HIT',
      },
      body: cachedEntry.payload,
    };
  }

  const fetchedAt = new Date(nowMs).toISOString();
  const feedsToFetch = resolveAllowedFeeds(categoryFilter);

  try {
    const settled = await Promise.allSettled(
      feedsToFetch.map(async (feed) => {
        const safeFeedUrl = resolveAllowedFeedUrl(feed.url);
        if (!safeFeedUrl) return [];

        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 5000);
        try {
          const response = await fetch(safeFeedUrl, {
            signal: controller.signal,
            headers: {
              'User-Agent': 'Mozilla/5.0 (compatible; LifeOS-News/2.0)',
              Accept: 'application/rss+xml, application/xml, text/xml',
            },
          });
          if (!response.ok) return [];
          const xml = (await response.text()).slice(0, MAX_RSS_RESPONSE_CHARS);
          return parseRssItems(xml, feed, fetchedAt);
        } catch {
          return [];
        } finally {
          clearTimeout(timer);
        }
      })
    );

    const seenTitles = new Set<string>();
    const combined: LiveNewsArticle[] = [];

    for (const result of settled) {
      if (result.status !== 'fulfilled') continue;
      for (const article of result.value) {
        const key = normalizeUrl(article.url);
        if (!key || seenTitles.has(key)) continue;
        if (queryFilter) {
          const haystack = `${article.title} ${article.description} ${article.source}`.toLowerCase();
          if (!haystack.includes(queryFilter)) continue;
        }
        seenTitles.add(key);
        combined.push(article);
      }
    }

    combined.sort((a, b) => Date.parse(b.published_at) - Date.parse(a.published_at));

    console.info(
      JSON.stringify({
        level: 'info',
        event: 'api.news.success',
        requestId,
        status: 200,
        count: combined.length,
        durationMs: Date.now() - startedAt,
      })
    );

    const responsePayload = {
      count: combined.length,
      fetchedAt,
      articles: combined.slice(0, 80),
    };
    if (combined.length > 0) {
      newsResponseCache.set(cacheKey, { cachedAt: Date.now(), payload: responsePayload });
    }

    return {
      status: 200,
      headers: {
        ...baseHeaders,
        'Content-Type': 'application/json',
        'Cache-Control': 'public, max-age=60, s-maxage=300, stale-while-revalidate=600',
        'X-Cache': 'MISS',
      },
      body: responsePayload,
    };
  } catch {
    return {
      status: 500,
      headers: { ...baseHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      body: { error: 'Unable to fetch news feeds at this time.' },
    };
  }
}

export default async function handler(req: any, res: any) {
  try {
    const response = await handleHttpNewsRequest(
      req?.method,
      req?.query,
      req?.headers,
      req?.socket?.remoteAddress
    );
    if (typeof res.setHeader === 'function') {
      for (const [key, value] of Object.entries(response.headers)) {
        res.setHeader(key, value);
      }
    }
    if (response.body === null) {
      return res.status(response.status).end();
    }
    return res.status(response.status).json(response.body);
  } catch {
    return res.status(500).json({ error: 'Unable to process news request.' });
  }
}
