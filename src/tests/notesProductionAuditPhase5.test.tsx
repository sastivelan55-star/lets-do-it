import { performance } from 'node:perf_hooks';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SyncQueueRecord } from '../db/storage';
import type { Note } from '../types';
import type { NoteFolder } from '../types/notesOrganization';
import {
  clearAllUnlockedNoteSessions,
  getUnlockedCount,
  isNoteUnlockedInMemory,
  markNoteUnlockedInMemory,
} from '../services/noteLockService';
import {
  filterNotesForCloudMigration,
  mergeCloudNotesWithLocalPending,
} from '../utils/noteSyncMerge';
import {
  buildDuplicatedNotePayload,
  clearNotePreviewCache,
  getNoteDisplayTitle,
  matchesNoteSearch,
  resolveNotePreview,
} from '../utils/notePreview';
import {
  deduplicateTagsCaseInsensitive,
  matchesBuiltinSmartCollection,
  resolveEffectiveNotePrivacy,
} from '../utils/noteOrganization';
import { sortNotes } from '../utils/sortUtils';
import { sanitizeExternalUrl } from '../utils/urlSanitizer';

function makeNote(overrides: Partial<Note> = {}): Note {
  return {
    id: overrides.id || 'n-default',
    userId: overrides.userId || 'user-1',
    title: overrides.title ?? 'Sample Title',
    content: overrides.content ?? 'Sample readable content.',
    category: overrides.category,
    folderId: overrides.folderId,
    tags: overrides.tags,
    isPinned: overrides.isPinned ?? false,
    isFavourite: overrides.isFavourite ?? false,
    manualOrder: overrides.manualOrder,
    isArchived: overrides.isArchived ?? false,
    isDeleted: overrides.isDeleted ?? false,
    deletedAt: overrides.deletedAt,
    isPrivate: overrides.isPrivate ?? false,
    isHiddenPreview: overrides.isHiddenPreview ?? false,
    isLocked: overrides.isLocked ?? false,
    appearance: overrides.appearance,
    attachments: overrides.attachments,
    createdAt: overrides.createdAt || '2026-12-20T09:00:00.000Z',
    updatedAt: overrides.updatedAt || '2026-12-30T10:00:00.000Z',
  };
}

function makeQueueRecord(
  partial: Partial<SyncQueueRecord> & Pick<SyncQueueRecord, 'entityId' | 'operation'>
): SyncQueueRecord {
  return {
    key: `notes:${partial.entityId}`,
    entityType: 'notes',
    entityId: partial.entityId,
    operation: partial.operation,
    payload: partial.payload ?? { userId: 'user-1' },
    updatedAt: partial.updatedAt || '2026-12-30T12:00:00.000Z',
    retryCount: partial.retryCount ?? 0,
  };
}

describe('Phase 5 — Notes System Final Production Audit Suite', () => {
  beforeEach(() => {
    clearNotePreviewCache();
    clearAllUnlockedNoteSessions();
  });

  describe('1. Sync Merge, Offline Tombstones & Conflict Protection', () => {
    it('prevents offline-deleted notes from resurrecting on cloud snapshot fetch', () => {
      const serverNotes: Note[] = [
        makeNote({ id: 'keep-1', title: 'Server Note' }),
        makeNote({ id: 'deleted-offline', title: 'Should Stay Deleted' }),
      ];
      const localNotes: Note[] = [makeNote({ id: 'keep-1', title: 'Server Note' })];
      const queue: SyncQueueRecord[] = [
        makeQueueRecord({ entityId: 'deleted-offline', operation: 'delete' }),
      ];

      const result = mergeCloudNotesWithLocalPending(serverNotes, localNotes, queue);
      expect(result.merged.map((n) => n.id)).toEqual(['keep-1']);
      expect(result.suppressedDeletedIds).toEqual(['deleted-offline']);
      expect(result.conflictCount).toBe(0);
    });

    it('preserves pending offline edits over stale cloud snapshots and detects true cloud-newer conflicts', () => {
      const offlineEditedNewer = makeNote({
        id: 'n-edit-1',
        title: 'Offline Edited Title',
        updatedAt: '2026-12-30T12:05:00.000Z',
      });
      const offlineEditedConflict = makeNote({
        id: 'n-conflict-1',
        title: 'Local Offline Draft',
        updatedAt: '2026-12-30T12:00:00.000Z',
      });

      const cloudNotes: Note[] = [
        makeNote({
          id: 'n-edit-1',
          title: 'Stale Cloud Title',
          updatedAt: '2026-12-30T11:00:00.000Z',
        }),
        makeNote({
          id: 'n-conflict-1',
          title: 'Another Device Newer Cloud Edit',
          updatedAt: '2026-12-30T12:10:00.000Z',
        }),
      ];

      const queue: SyncQueueRecord[] = [
        makeQueueRecord({
          entityId: 'n-edit-1',
          operation: 'upsert',
          payload: { value: offlineEditedNewer, userId: 'user-1' },
          updatedAt: offlineEditedNewer.updatedAt,
        }),
        makeQueueRecord({
          entityId: 'n-conflict-1',
          operation: 'upsert',
          payload: { value: offlineEditedConflict, userId: 'user-1' },
          updatedAt: offlineEditedConflict.updatedAt,
        }),
      ];

      const res = mergeCloudNotesWithLocalPending(cloudNotes, [], queue);
      expect(res.conflictCount).toBe(1);
      expect(res.preservedPendingIds).toEqual(['n-edit-1', 'n-conflict-1']);
      // Neither local offline edit is silently wiped out
      expect(res.merged.find((n) => n.id === 'n-edit-1')?.title).toBe('Offline Edited Title');
      expect(res.merged.find((n) => n.id === 'n-conflict-1')?.title).toBe('Local Offline Draft');
    });

    it('keeps offline-created notes visible until flushed to Supabase', () => {
      const offlineCreated = makeNote({
        id: 'offline-created-uuid',
        title: 'Created Offline',
        updatedAt: '2026-12-30T12:30:00.000Z',
      });
      const cloudNotes: Note[] = [
        makeNote({ id: 'server-1', title: 'Server Note', updatedAt: '2026-12-30T10:00:00.000Z' }),
      ];
      const queue: SyncQueueRecord[] = [
        makeQueueRecord({
          entityId: offlineCreated.id,
          operation: 'upsert',
          payload: { value: offlineCreated, userId: 'user-1' },
          updatedAt: offlineCreated.updatedAt,
        }),
      ];

      const res = mergeCloudNotesWithLocalPending(cloudNotes, [offlineCreated], queue);
      expect(res.merged).toHaveLength(2);
      expect(res.merged[0].id).toBe('offline-created-uuid');
    });

    it('blocks migration of locally deleted notes queued in syncQueue while keeping blank-title content notes', () => {
      const localNotes: Note[] = [
        makeNote({ id: 'already-in-cloud', title: 'Synced' }),
        makeNote({ id: 'queued-delete', title: 'Deleted Locally' }),
        makeNote({ id: 'blank-ghost', title: '   ', content: '   ' }),
        makeNote({ id: 'untitled-with-body', title: '', content: 'Important captured thought' }),
      ];
      const queue: SyncQueueRecord[] = [
        makeQueueRecord({ entityId: 'queued-delete', operation: 'delete' }),
      ];

      const eligible = filterNotesForCloudMigration(
        localNotes,
        new Set(['already-in-cloud']),
        queue
      );
      expect(eligible.map((n) => n.id)).toEqual(['untitled-with-body']);
    });

    it('upsertCloudNote falls back cleanly when remote DB lacks extended Phase 1-4 columns', async () => {
      vi.resetModules();
      const upsertPayloads: unknown[] = [];
      let callIdx = 0;

      vi.doMock('../services/supabaseClient', () => ({
        getSupabase: () => ({
          from: () => ({
            upsert: (payload: unknown) => {
              upsertPayloads.push(payload);
              return {
                select: () => ({
                  single: async () => {
                    callIdx += 1;
                    if (callIdx === 1) {
                      return {
                        data: null,
                        error: { code: 'PGRST204', message: 'column "folder_id" of relation "notes" does not exist' },
                      };
                    }
                    return {
                      data: {
                        id: '11111111-1111-4111-8111-111111111111',
                        user_id: 'user-1',
                        title: 'Offline Note',
                        content: 'Synced body',
                        category: 'General',
                        is_pinned: false,
                        created_at: '2026-12-30T09:00:00Z',
                        updated_at: '2026-12-30T10:00:00Z',
                      },
                      error: null,
                    };
                  },
                }),
              };
            },
          }),
        }),
        requireValidCloudSession: async (uid: string) => ({ userId: uid }),
      }));

      const { upsertCloudNote } = await import('../services/noteService');
      const note = makeNote({
        id: '11111111-1111-4111-8111-111111111111',
        title: 'Offline Note',
        content: 'Synced body',
        folderId: 'fld-1',
        tags: ['தமிழ்'],
        isFavourite: true,
      });

      const saved = await upsertCloudNote(note, 'user-1');
      expect(upsertPayloads).toHaveLength(2);
      expect(saved.folderId).toBe('fld-1');
      expect(saved.tags).toEqual(['தமிழ்']);
      expect(saved.isFavourite).toBe(true);
      vi.doUnmock('../services/supabaseClient');
    });
  });

  describe('2. Content Preservation, Edge Cases, Tamil UTF-8 & URL Security', () => {
    it('never mutates original note title or raw content regardless of detected format', () => {
      const samples: Note[] = [
        makeNote({ id: 'e1', title: '', content: '' }),
        makeNote({
          id: 'e2',
          title: '   ',
          content: '- [ ] Buy milk\n- [x] Call doctor\n```ts\nconst x = 1;\n```\nhttps://example.com',
        }),
        makeNote({
          id: 'e3',
          title: 'தமிழ் குறிப்பு & Study Guide 🚀',
          content: 'திருக்குறள் அறம் பொருள் இன்பம்.\n| Word | Meaning |\n|---|---|\n| அறம் | Virtue |\nFormula: $E = mc^2$',
          tags: ['தமிழ்', '  study ', 'Study'],
        }),
        makeNote({
          id: 'e4',
          title: 'Very long unspaced token ' + 'x'.repeat(180),
          content: 'Line '.repeat(25_000), // ~125 KB note
        }),
      ];

      for (const note of samples) {
        const titleSnapshot = note.title;
        const contentSnapshot = note.content;
        const preview = resolveNotePreview(note);
        expect(note.title).toBe(titleSnapshot);
        expect(note.content).toBe(contentSnapshot);
        expect(preview).toBeDefined();
      }

      expect(getNoteDisplayTitle(samples[0])).toBe('Untitled note');
      expect(deduplicateTagsCaseInsensitive(samples[2].tags || [])).toEqual(['தமிழ்', 'study']);
    });

    it('rejects javascript:/data: injection URLs while preserving safe https URLs', () => {
      expect(sanitizeExternalUrl('javascript:alert(1)')).toBeNull();
      expect(sanitizeExternalUrl('data:text/html,<script>alert(1)</script>')).toBeNull();
      expect(sanitizeExternalUrl('https://orbit.example.com/docs?q=1')).toBe(
        'https://orbit.example.com/docs?q=1'
      );
    });

    it('preserves folderId and appearance safely on duplicate without duplicating lock or pin state', () => {
      const original = makeNote({
        title: 'Template Note',
        folderId: 'fld-work',
        isPinned: true,
        isLocked: true,
        isPrivate: true,
        appearance: { colorId: 'mint', iconName: '📌', iconType: 'emoji' },
      });
      const copy = buildDuplicatedNotePayload(original);
      expect(copy.title).toBe('Template Note (Copy)');
      expect(copy.folderId).toBe('fld-work');
      expect(copy.appearance?.colorId).toBe('mint');
      expect(copy.isPinned).toBe(false);
      expect((copy as Note).isLocked).toBeUndefined();
    });
  });

  describe('3. Privacy, Protected Folder Inheritance & Lock Session Isolation', () => {
    it('masks locked and private-folder note content across search and smart collections', () => {
      const folders: NoteFolder[] = [
        {
          id: 'fld-secret',
          name: 'Private Vault',
          parentId: null,
          isPrivate: true,
          createdAt: '2026-12-01T00:00:00Z',
          updatedAt: '2026-12-01T00:00:00Z',
        },
        {
          id: 'fld-secret-child',
          name: 'Tax Docs',
          parentId: 'fld-secret',
          createdAt: '2026-12-01T00:00:00Z',
          updatedAt: '2026-12-01T00:00:00Z',
        },
      ];

      const folderPrivateNote = makeNote({
        id: 'sec-1',
        title: 'Income Filing',
        content: '- [ ] secret bank token xyz-999\nhttps://bank.example.com',
        folderId: 'fld-secret-child',
        isPrivate: false,
      });

      const lockedNote = makeNote({
        id: 'lock-1',
        title: 'Passphrase Secret',
        content: 'top secret vault phrase alpha',
        isLocked: true,
      });

      const privacy = resolveEffectiveNotePrivacy(folderPrivateNote, folders);
      expect(privacy.inheritedFromPrivateFolder).toBe(true);
      expect(privacy.isProtected).toBe(true);

      // Must NOT match secret body words in search
      expect(
        matchesNoteSearch(folderPrivateNote, 'xyz-999', {
          isProtectedFolder: privacy.inheritedFromPrivateFolder,
          showTitleOnLockedNotes: false,
        })
      ).toBe(false);

      // Locked note must hide title and body when showTitleOnLockedNotes = false
      expect(
        matchesNoteSearch(lockedNote, 'passphrase', {
          isProtectedFolder: false,
          showTitleOnLockedNotes: false,
        })
      ).toBe(false);
      expect(
        matchesNoteSearch(lockedNote, 'alpha', {
          isProtectedFolder: false,
          showTitleOnLockedNotes: true,
        })
      ).toBe(false);

      // Must NOT leak into content-derived smart collections
      expect(matchesBuiltinSmartCollection(folderPrivateNote, 'checklists', folders)).toBe(false);
      expect(matchesBuiltinSmartCollection(folderPrivateNote, 'website-links', folders)).toBe(false);

      // Unlock session clears completely on relock / sign-out
      markNoteUnlockedInMemory(lockedNote.id, 10);
      expect(isNoteUnlockedInMemory(lockedNote.id)).toBe(true);
      expect(getUnlockedCount()).toBe(1);
      clearAllUnlockedNoteSessions();
      expect(isNoteUnlockedInMemory(lockedNote.id)).toBe(false);
      expect(getUnlockedCount()).toBe(0);
    });
  });

  describe('4. Performance & Scalability Benchmarks (10 to 5,000 Notes)', () => {
    function generateSyntheticNotes(count: number): Note[] {
      const result: Note[] = new Array(count);
      const categories = ['General', 'Technical & DSA', 'Finance', 'Personal', 'Projects'];
      for (let i = 0; i < count; i++) {
        const mod = i % 5;
        const content =
          mod === 0
            ? `- [ ] Task ${i} alpha\n- [x] Done ${i}\nRegular description line ${i}`
            : mod === 1
              ? `# Heading ${i}\n\`\`\`ts\nexport const v${i} = ${i} * 2;\n\`\`\`\nNotes for ${i}`
              : mod === 2
                ? `| Item | Cost |\n|---|---|\n| Item ${i} | $${i + 10} |\nSummary line`
                : `Quick capture note #${i} mentioning keyword-${i % 10} and https://example.com/${i}`;
        result[i] = makeNote({
          id: `bench-${i}`,
          title: `Note ${i} ${mod === 3 ? 'தமிழ்' : 'Workspace'}`,
          content,
          category: categories[mod],
          tags: [`tag-${i % 12}`, `grp-${i % 4}`],
          isPinned: i < 4,
          isFavourite: i % 10 === 0,
          updatedAt: new Date(1798600000000 - i * 60_000).toISOString(),
        });
      }
      return result;
    }

    it('processes sorting, search, smart filtering, and 24-card preview resolution within fast latency bounds up to 5,000 notes', () => {
      const sizes = [10, 100, 500, 1000, 5000] as const;
      for (const size of sizes) {
        clearNotePreviewCache();
        const dataset = generateSyntheticNotes(size);

        const t0 = performance.now();
        const sorted = sortNotes(dataset, 'updated_desc');
        const tSort = performance.now() - t0;

        const t1 = performance.now();
        const searchMatches = sorted.filter((n) => matchesNoteSearch(n, 'keyword-3'));
        const tSearch = performance.now() - t1;

        const t2 = performance.now();
        const batchSlice = sorted.slice(0, 24);
        const previews = batchSlice.map((n) => resolveNotePreview(n));
        const tPreview = performance.now() - t2;

        expect(sorted).toHaveLength(size);
        expect(searchMatches.length).toBeGreaterThan(0);
        expect(previews).toHaveLength(Math.min(24, size));

        // Guard against O(N^2) regressions even at 5,000 notes
        expect(tSort).toBeLessThan(250);
        expect(tSearch).toBeLessThan(400);
        expect(tPreview).toBeLessThan(100);
      }
    });
  });
});
