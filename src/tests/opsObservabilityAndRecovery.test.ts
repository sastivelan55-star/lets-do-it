import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { handleHttpHealthRequest } from '../../api/health';
import { handleHttpNewsRequest, resetNewsCache, resetNewsRateLimits } from '../../api/news';
import {
  clearWeatherCache,
  fetchWeatherWithCache,
  getCachedWeather,
  type WeatherLocationInput,
} from '../utils/weatherCache';
import { logger, redactObject, redactSensitiveValue } from '../utils/logger';
import { clearAppToasts, subscribeAppToasts } from '../utils/errorToast';
import { executeServiceCall } from '../services/serviceResult';
import { fetchUserNotesSafe } from '../services/noteService';
import { getDefaultSettings, getPreImportRollbackSnapshot, savePreImportRollbackSnapshot, clearPreImportRollbackSnapshot } from '../db/storage';
import { buildFullBackupSnapshot, executeAtomicBackupRestore, parseAndValidateBackupJson } from '../context/AppContext';
import type { AppData } from '../types';

function installMockLocalStorage(): Record<string, string> {
  const store: Record<string, string> = {};
  const ls = {
    getItem: (k: string) => (k in store ? store[k] : null),
    setItem: (k: string, v: string) => {
      store[k] = String(v);
    },
    removeItem: (k: string) => {
      delete store[k];
    },
    clear: () => {
      for (const k of Object.keys(store)) delete store[k];
    },
    key: (i: number) => Object.keys(store)[i] ?? null,
    get length() {
      return Object.keys(store).length;
    },
  };
  vi.stubGlobal('window', {
    localStorage: ls,
    setTimeout: globalThis.setTimeout,
  });
  vi.stubGlobal('localStorage', ls);
  return store;
}

describe('Ops: Caching, Error Recovery, Observability & Rollback Backups (4/5)', () => {
  const envRef = (globalThis as { process?: { env: Record<string, string | undefined> } }).process!.env;
  const origEnv = { ...envRef };

  beforeEach(() => {
    resetNewsRateLimits();
    resetNewsCache();
    clearAppToasts();
    clearWeatherCache();
    for (const k of Object.keys(envRef)) {
      if (!(k in origEnv)) delete envRef[k];
    }
    Object.assign(envRef, origEnv);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    for (const k of Object.keys(envRef)) {
      if (!(k in origEnv)) delete envRef[k];
    }
    Object.assign(envRef, origEnv);
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  describe('Multi-Layer Caching (#13)', () => {
    it('serves /api/news with s-maxage stale-while-revalidate headers and in-memory HIT cache on repeat queries', async () => {
      // This test targets the direct RSS adapter, not the Vercel database path.
      vi.stubEnv('VERCEL', '0');
      const fetchMock = vi.fn(async () =>
        new Response(
          `<rss><channel>
            <item>
              <title>Cached Headline Check</title>
              <link>https://www.bbc.co.uk/sport/tennis/999</link>
              <description>Cache test item</description>
            </item>
          </channel></rss>`,
          { status: 200 }
        )
      );
      vi.stubGlobal('fetch', fetchMock);

      const first = await handleHttpNewsRequest('GET', { category: 'Sports' });
      expect(first.status).toBe(200);
      expect(first.headers['Cache-Control']).toContain('s-maxage=300');
      expect(first.headers['Cache-Control']).toContain('stale-while-revalidate=600');
      expect(first.headers['X-Cache']).toBe('MISS');
      const callsAfterFirst = fetchMock.mock.calls.length;
      expect(callsAfterFirst).toBeGreaterThan(0);

      const second = await handleHttpNewsRequest('GET', { category: 'Sports' });
      expect(second.status).toBe(200);
      expect(second.headers['X-Cache']).toBe('HIT');
      expect(fetchMock.mock.calls.length).toBe(callsAfterFirst);
    });

    it('caches Open-Meteo weather in memory + localStorage within TTL and avoids duplicate upstream calls', async () => {
      installMockLocalStorage();
      const baseLoc: WeatherLocationInput = {
        city: 'Chennai',
        lat: 13.0827,
        lon: 80.2707,
        temp: '--°C',
        condition: 'Loading',
        high: '--°C',
        low: '--°C',
        humidity: '--%',
        wind: '-- km/h',
        aqi: 'Live Open-Meteo',
      };

      const weatherFetcher = vi.fn(async () =>
        new Response(
          JSON.stringify({
            current: {
              temperature_2m: 31.4,
              relative_humidity_2m: 68,
              wind_speed_10m: 14,
              weather_code: 2,
            },
            daily: {
              temperature_2m_max: [33],
              temperature_2m_min: [25],
            },
          }),
          { status: 200 }
        )
      );

      const first = await fetchWeatherWithCache(baseLoc, {
        nowMs: 1_000_000,
        fetcher: weatherFetcher as unknown as typeof fetch,
      });
      expect(first.error).toBeNull();
      expect(first.fromCache).toBe(false);
      expect(first.data?.temp).toBe('31°C');
      expect(first.data?.condition).toBe('Partly Cloudy');
      expect(weatherFetcher).toHaveBeenCalledTimes(1);

      // Immediate reload / city switch back hits warm cache with 0 extra fetch calls
      const second = await fetchWeatherWithCache(baseLoc, {
        nowMs: 1_000_000 + 60_000,
        fetcher: weatherFetcher as unknown as typeof fetch,
      });
      expect(second.fromCache).toBe(true);
      expect(second.data?.temp).toBe('31°C');
      expect(weatherFetcher).toHaveBeenCalledTimes(1);

      expect(getCachedWeather('Chennai', 1_000_000 + 60_000)?.temp).toBe('31°C');

      // After TTL expires, refreshes from upstream
      const third = await fetchWeatherWithCache(baseLoc, {
        nowMs: 1_000_000 + 20 * 60_000,
        fetcher: weatherFetcher as unknown as typeof fetch,
      });
      expect(third.fromCache).toBe(false);
      expect(weatherFetcher).toHaveBeenCalledTimes(2);
    });
  });

  describe('Structured Error Handling & User Toasts (#14)', () => {
    it('executeServiceCall and service *Safe wrappers return { data, error } and trigger clean user toasts without rejecting', async () => {
      const toastEvents: string[] = [];
      const unsubscribe = subscribeAppToasts((items) => {
        if (items.length > 0) {
          toastEvents.push(items[items.length - 1].message);
        }
      });

      const failed = await executeServiceCall('Sync notes', async () => {
        throw new Error('Failed using Bearer eyJhbGciOi.payload.sig for admin@example.com');
      });
      expect(failed.data).toBeNull();
      expect(failed.error).toBeTruthy();
      expect(failed.error).not.toContain('eyJhbGciOi');
      expect(failed.error).not.toContain('admin@example.com');
      expect(toastEvents.length).toBeGreaterThanOrEqual(1);

      const notesRes = await fetchUserNotesSafe('user-offline');
      expect(notesRes.data).toBeNull();
      expect(typeof notesRes.error).toBe('string');

      unsubscribe();
    });
  });

  describe('Structured Logger & /api/health (#15)', () => {
    it('redacts tokens, JWTs, API keys, and emails in structured logger output', () => {
      const redactedText = redactSensitiveValue(
        'Contact alice.dev@example.com with Bearer secret.jwt.val key=AIzaSyA1234567890123456789 sk-proj-abcdef123456789012345'
      );
      expect(redactedText).not.toContain('alice.dev@example.com');
      expect(redactedText).not.toContain('secret.jwt.val');
      expect(redactedText).not.toContain('AIzaSyA1234567890123456789');
      expect(redactedText).not.toContain('sk-proj-abcdef123456789012345');
      expect(redactedText).toContain('[REDACTED_EMAIL]');

      const redactedObj = redactObject({
        email: 'user@example.com',
        authorization: 'Bearer abc',
        nested: { apiKey: '12345', safeCount: 3 },
      }) as Record<string, any>;
      expect(redactedObj.email).toBe('[REDACTED]');
      expect(redactedObj.authorization).toBe('[REDACTED]');
      expect(redactedObj.nested.apiKey).toBe('[REDACTED]');
      expect(redactedObj.nested.safeCount).toBe(3);

      const entry = logger.info('HealthTest', 'User bob@example.com signed in', { token: 'secret-tok' });
      expect(entry.message).not.toContain('bob@example.com');
      expect((entry.context as Record<string, unknown>).token).toBe('[REDACTED]');
    });

    it('GET /api/health returns service readiness without leaking keys and enforces CORS', async () => {
      delete envRef.SUPABASE_URL;
      delete envRef.VITE_SUPABASE_URL;
      delete envRef.GEMINI_API_KEY;
      delete envRef.OPENAI_API_KEY;

      const blocked = await handleHttpHealthRequest('GET', { origin: 'https://evil.example' });
      expect(blocked.status).toBe(403);

      const degraded = await handleHttpHealthRequest('GET', { origin: 'http://localhost:5173' });
      expect(degraded.status).toBe(200);
      expect(degraded.headers['Cache-Control']).toBe('no-store');
      expect(degraded.body?.status).toBe('degraded');
      expect((degraded.body?.integrations as any)?.news?.feedCount).toBeGreaterThan(0);

      envRef.SUPABASE_URL = 'https://demo.supabase.co';
      envRef.SUPABASE_ANON_KEY = 'anon-key-valid-value';
      envRef.GEMINI_API_KEY = 'AIzaSyFakeKeyForReadinessCheck123456';

      const ready = await handleHttpHealthRequest('GET', { origin: 'https://lets-do-it-cr4w.vercel.app' });
      expect(ready.status).toBe(200);
      expect(ready.body?.status).toBe('ok');
      expect((ready.body?.integrations as any)?.supabase?.configured).toBe(true);
      expect((ready.body?.integrations as any)?.gemini?.configured).toBe(true);
      const serialized = JSON.stringify(ready.body);
      expect(serialized).not.toContain('AIzaSyFakeKeyForReadinessCheck123456');
      expect(serialized).not.toContain('anon-key-valid-value');
    });
  });

  describe('Atomic Backups & Automatic Rollback (#16)', () => {
    it('exports schemaVersion + exportedAt timestamp and rolls back automatically on mid-import failure', async () => {
      installMockLocalStorage();

      const preData: AppData = {
        exportedAt: '2026-12-17T00:00:00Z',
        version: 2,
        schemaVersion: '2.0.0',
        settings: getDefaultSettings(),
        tasks: [
          {
            id: 'existing-task',
            title: 'Keep me safe',
            lifeArea: 'technical',
            priority: 'high',
            status: 'not-started',
            dueDate: '2026-12-18',
            createdAt: '2026-12-17T00:00:00Z',
            updatedAt: '2026-12-17T00:00:00Z',
          },
        ],
        schedules: [],
        notes: [],
        dailyRecords: [],
        roadmapMilestones: [],
        communicationEntries: [],
        careerItems: [],
        internshipApplications: [],
        projects: [],
        contentItems: [],
        healthEntries: [],
        weeklyReviews: [],
        groceries: {
          activeListId: 'list-weekly',
          lists: [{ id: 'list-weekly', name: 'Weekly', color: '#10b981', createdAt: '2026-12-17', updatedAt: '2026-12-17' }],
          items: [],
        },
      };

      const exported = buildFullBackupSnapshot(preData, {
        settings: preData.settings,
        tasks: preData.tasks,
        schedules: [],
        notes: [],
        uploads: [],
        projects: [],
        milestones: [],
        dailyRecords: [],
        communicationSessions: [],
        groceries: {
          activeListId: preData.groceries?.activeListId || 'list-weekly',
          lists: preData.groceries?.lists || [],
          items: preData.groceries?.items || [],
        },
      });
      expect(exported.version).toBe(2);
      expect(exported.schemaVersion).toBe('2.0.0');
      expect(typeof exported.exportedAt).toBe('string');

      const incomingValidated = parseAndValidateBackupJson(
        JSON.stringify({
          ...exported,
          tasks: [
            {
              id: 'incoming-task',
              title: 'New incoming task',
              lifeArea: 'career',
              priority: 'medium',
              status: 'not-started',
              dueDate: '2026-12-18',
              createdAt: '2026-12-18T00:00:00Z',
              updatedAt: '2026-12-18T00:00:00Z',
            },
          ],
        })
      );

      let liveDbState = preData;
      await expect(
        executeAtomicBackupRestore({
          validated: incomingValidated,
          mode: 'replace',
          captureSnapshot: async () => liveDbState,
          saveRollbackRecord: (snap) => {
            savePreImportRollbackSnapshot(snap);
          },
          applyRestore: async (newData) => {
            // Partially mutate IndexedDB, then fail before groceries commit
            liveDbState = { ...newData };
          },
          applyGroceries: () => {
            throw new Error('Simulated storage quota failure during grocery write');
          },
          rollbackRestore: async (snap) => {
            liveDbState = snap;
          },
        })
      ).rejects.toThrow(/automatically restored/i);

      // Workspace state was rolled back to the exact pre-import state
      expect(liveDbState.tasks[0].id).toBe('existing-task');
      // Pre-import safety snapshot was persisted cleanly
      const savedRollback = getPreImportRollbackSnapshot();
      expect(savedRollback?.data.tasks[0].id).toBe('existing-task');
      clearPreImportRollbackSnapshot();
      expect(getPreImportRollbackSnapshot()).toBeNull();
    });
  });
});
