import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  handleHttpNewsRequest,
  resetNewsRateLimits,
  MAX_NEWS_QUERY_KEYS,
  MAX_NEWS_REQUEST_BYTES,
} from '../../api/news';
import { handleHttpAiRequest, resetAiRateLimits, MAX_AI_RAW_PAYLOAD_CHARS } from '../../api/ai';
import { batchUpsertCloudTasks, restoreCloudTasks, seedStarterTasks } from '../services/taskService';
import type { Task } from '../types';

describe('Backend Resilience, DB Blueprint & N+1 Elimination (3/5)', () => {
  beforeEach(() => {
    resetNewsRateLimits();
    resetAiRateLimits();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('API Payload & Query Limits (#08)', () => {
    it('rejects oversized Content-Length on /api/ai before parsing body', async () => {
      const res = await handleHttpAiRequest(
        'POST',
        { 'content-length': String(MAX_AI_RAW_PAYLOAD_CHARS + 500) },
        '127.0.0.1',
        '{"action":"status"}'
      );
      expect(res.status).toBe(413);
      expect(res.body.success).toBe(false);
    });

    it('rejects oversized Content-Length and excessive query params on /api/news', async () => {
      const oversizedRes = await handleHttpNewsRequest(
        'GET',
        { category: 'All' },
        { 'content-length': String(MAX_NEWS_REQUEST_BYTES + 1) },
        '127.0.0.1'
      );
      expect(oversizedRes.status).toBe(413);
      expect(oversizedRes.body?.error).toContain('Payload too large');

      const tooManyQueryKeys: Record<string, string> = {};
      for (let i = 0; i <= MAX_NEWS_QUERY_KEYS; i++) {
        tooManyQueryKeys[`param_${i}`] = '1';
      }
      const queryRes = await handleHttpNewsRequest('GET', tooManyQueryKeys, {}, '127.0.0.1');
      expect(queryRes.status).toBe(400);
      expect(queryRes.body?.error).toContain('Too many query parameters');
    });
  });

  describe('Normalized Schema & Composite Indexes (#11, #12)', () => {
    it('supabase/schema_and_indexes.sql covers all core normalized tables, constraints, and composite indexes', () => {
      const rootDir = path.resolve(import.meta.dirname, '../..');
      const blueprintPath = path.join(rootDir, 'supabase', 'schema_and_indexes.sql');
      const sql = fs.readFileSync(blueprintPath, 'utf8');

      const requiredTables = [
        'tasks',
        'custom_task_lists',
        'daily_task_completions',
        'schedules',
        'notes',
        'projects',
        'roadmap_milestones',
        'grocery_lists',
        'grocery_items',
        'vault_collections',
        'vault_resources',
        'user_uploads',
        'daily_records',
        'user_settings',
        'communication_sessions',
        'push_subscriptions',
        'reminders',
        'notifications',
        'hunter_profiles',
        'xp_ledger',
        'hunter_achievements',
      ];

      for (const table of requiredTables) {
        expect(sql, `Missing table ${table} in schema_and_indexes.sql`).toContain(
          `CREATE TABLE IF NOT EXISTS public.${table}`
        );
      }

      // Foreign keys, soft delete flags, and timestamps
      expect(sql).toContain('REFERENCES auth.users(id) ON DELETE CASCADE');
      expect(sql).toContain('REFERENCES public.grocery_lists(id) ON DELETE CASCADE');
      expect(sql).toContain('REFERENCES public.vault_collections(id) ON DELETE SET NULL');
      expect(sql).toContain('is_deleted');
      expect(sql).toContain('deleted_at');
      expect(sql).toContain('created_at');
      expect(sql).toContain('updated_at');

      // Required composite indexes
      expect(sql).toContain('ON public.tasks (user_id, is_deleted, due_date)');
      expect(sql).toContain('ON public.tasks (user_id, updated_at DESC)');
      expect(sql).toContain('ON public.projects (user_id, updated_at DESC)');
      expect(sql).toContain('ON public.vault_resources (user_id, updated_at DESC)');
    });
  });

  describe('Batched Cloud Sync Operations (#12)', () => {
    it('batchUpsertCloudTasks upserts multiple UUID tasks in a single Supabase call rather than N+1 queries', async () => {
      const upsertSpy = vi.fn(() => ({
        select: vi.fn(async () => ({
          data: [
            {
              id: '11111111-1111-4111-8111-111111111111',
              user_id: 'user-1',
              title: 'Task 1',
              description: null,
              area: 'technical',
              project_id: null,
              due_date: '2026-12-18',
              planned_start: null,
              estimated_minutes: null,
              actual_minutes: null,
              priority: 'high',
              status: 'completed',
              recurring_rule: null,
              notes: null,
              completed_at: '2026-12-18T00:00:00Z',
              created_at: '2026-12-18T00:00:00Z',
              updated_at: '2026-12-18T00:00:00Z',
            },
            {
              id: '22222222-2222-4222-8222-222222222222',
              user_id: 'user-1',
              title: 'Task 2',
              description: null,
              area: 'career',
              project_id: null,
              due_date: '2026-12-18',
              planned_start: null,
              estimated_minutes: null,
              actual_minutes: null,
              priority: 'medium',
              status: 'completed',
              recurring_rule: null,
              notes: null,
              completed_at: '2026-12-18T00:00:00Z',
              created_at: '2026-12-18T00:00:00Z',
              updated_at: '2026-12-18T00:00:00Z',
            },
          ],
          error: null,
        })),
      }));
      const insertSpy = vi.fn(() => ({
        select: vi.fn(async () => ({ data: [], error: null })),
      }));

      const supabaseMod = await import('../services/supabaseClient');
      vi.spyOn(supabaseMod, 'getSupabase').mockReturnValue({
        auth: {
          getSession: vi.fn(async () => ({
            data: {
              session: {
                access_token: 'tok',
                expires_at: Math.floor(Date.now() / 1000) + 3600,
                user: { id: 'user-1' },
              },
            },
            error: null,
          })),
        },
        from: () => ({
          upsert: upsertSpy,
          insert: insertSpy,
        }),
      } as any);

      const tasks: Task[] = [
        {
          id: '11111111-1111-4111-8111-111111111111',
          userId: 'user-1',
          title: 'Task 1',
          lifeArea: 'technical',
          dueDate: '2026-12-18',
          priority: 'high',
          status: 'completed',
          createdAt: '2026-12-18T00:00:00Z',
          updatedAt: '2026-12-18T00:00:00Z',
        },
        {
          id: '22222222-2222-4222-8222-222222222222',
          userId: 'user-1',
          title: 'Task 2',
          lifeArea: 'career',
          dueDate: '2026-12-18',
          priority: 'medium',
          status: 'completed',
          createdAt: '2026-12-18T00:00:00Z',
          updatedAt: '2026-12-18T00:00:00Z',
        },
      ];

      const saved = await batchUpsertCloudTasks(tasks, 'user-1');
      expect(saved).toHaveLength(2);
      expect(upsertSpy).toHaveBeenCalledTimes(1);
      expect(insertSpy).not.toHaveBeenCalled();
    });

    it('seedStarterTasks inserts all starter tasks in a single batch call and restoreCloudTasks batches non-reparented IDs', async () => {
      const insertSpy = vi.fn((rows: unknown[]) => ({
        select: vi.fn(async () => ({
          data: rows.map((_, idx) => ({
            id: `00000000-0000-4000-8000-00000000000${idx + 1}`,
            user_id: 'user-1',
            title: `Starter ${idx + 1}`,
            description: null,
            area: 'technical',
            project_id: null,
            due_date: '2026-12-18',
            planned_start: null,
            estimated_minutes: 30,
            actual_minutes: null,
            priority: 'medium',
            status: 'not-started',
            recurring_rule: null,
            notes: null,
            completed_at: null,
            created_at: '2026-12-18T00:00:00Z',
            updated_at: '2026-12-18T00:00:00Z',
          })),
          error: null,
        })),
      }));

      const inSpy = vi.fn(() => ({
        eq: vi.fn(async () => ({ error: null })),
      }));
      const eqIdSpy = vi.fn(() => ({
        eq: vi.fn(async () => ({ error: null })),
      }));
      const updateSpy = vi.fn(() => ({
        in: inSpy,
        eq: eqIdSpy,
      }));

      const supabaseMod = await import('../services/supabaseClient');
      vi.spyOn(supabaseMod, 'getSupabase').mockReturnValue({
        auth: {
          getSession: vi.fn(async () => ({
            data: {
              session: {
                access_token: 'tok',
                expires_at: Math.floor(Date.now() / 1000) + 3600,
                user: { id: 'user-1' },
              },
            },
            error: null,
          })),
        },
        from: () => ({
          insert: insertSpy,
          update: updateSpy,
        }),
      } as any);

      const seeded = await seedStarterTasks('user-1');
      expect(seeded.length).toBeGreaterThanOrEqual(5);
      expect(insertSpy).toHaveBeenCalledTimes(1);

      await restoreCloudTasks(
        [
          { id: 'root-id', parentId: null },
          { id: 'child-1' },
          { id: 'child-2' },
          { id: 'child-3' },
        ],
        'user-1'
      );
      // 1 batched `.in()` update for all children + 1 update for reparented root = 2 calls (not 4!)
      expect(updateSpy).toHaveBeenCalledTimes(2);
      expect(inSpy).toHaveBeenCalledWith('id', ['child-1', 'child-2', 'child-3']);
    });
  });
});
