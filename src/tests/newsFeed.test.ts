import { describe, it, expect } from 'vitest';
import { normalizeUrl, parseProvider, providers } from '../../server/news/providers';
import { changes, mergeRows, related } from '../services/newsFeed';
import { handleHttpNewsRequest, hasDisallowedUrlParam } from '../../api/news';
import type { NewsArticleItem } from '../pages/PulseFlowPage';

describe('News synchronization', () => {
  it('accepts the page selector while still refusing publisher URL overrides', () => {
    expect(hasDisallowedUrlParam({ stream: '1', since: '0' })).toBe(false);
    expect(hasDisallowedUrlParam({ stream: '1', feed: 'https://example.org' })).toBe(true);
  });
  it('does not let anonymous readers start work', async () => {
    expect((await handleHttpNewsRequest('POST', { sync: '1' })).status).toBe(403);
  });
  it('only enables licensed APIs with an explicit daily budget', () => {
    expect(providers({ GNEWS_API_KEY: 'test' }).some((p) => p.format === 'gnews')).toBe(false);
    expect(
      providers({ GNEWS_API_KEY: 'test', GNEWS_LICENSED: 'true', GNEWS_DAILY_REQUESTS: '24' }).find(
        (p) => p.format === 'gnews',
      )?.interval,
    ).toBe(3600);
  });
  it('normalizes tracking links without merging different article identifiers', () => {
    expect(normalizeUrl('https://Example.org/?utm_campaign=x&b=1&a=2#share')).toBe(
      'https://example.org/?a=2&b=1',
    );
    expect(normalizeUrl('javascript:alert(1)')).toBe('');
    expect(normalizeUrl('https://example.org/?id=1')).not.toBe(
      normalizeUrl('https://example.org/?id=2'),
    );
  });
  it('does not infer publication time from a discovery timestamp', () => {
    const provider = providers({}).find((p) => p.format === 'gdelt')!;
    expect(
      parseProvider(
        provider,
        JSON.stringify({
          articles: [{ title: 'சென்னை', url: 'https://example.org/', seendate: '20240101T000000Z' }],
        }),
      )[0],
    ).toMatchObject({ published_at: null, language: 'ta', location: 'சென்னை' });
  });
  it('stages changes without mutating an open reader and groups related reports', () => {
    const row = (id: string, version: string) => ({ id, version, timestamp: 1 }) as NewsArticleItem;
    const original = [row('a', '1'), row('b', '1')];
    const updated = mergeRows(original, [row('a', '2'), row('c', '1'), row('c', '1')]);
    expect(changes(original, updated).map((a) => a.id)).toEqual(['a', 'c']);
    expect(original[0].version).toBe('1');
    expect(changes(updated, updated)).toEqual([]);
    expect(related('district schools rain closures', 'rain closures district schools today')).toBe(true);
    expect(related('district schools rain closures', 'economy trade growth')).toBe(false);
  });
});
