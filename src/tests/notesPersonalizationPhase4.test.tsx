import { describe, it, expect, beforeEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Note } from '../types';
import {
  DEFAULT_NOTES_ACCOUNT_PREFS,
  DEFAULT_NOTES_DEVICE_PREFS,
  getNoteAccentSwatch,
  type NoteFolder,
  type NoteSmartRule,
} from '../types/notesOrganization';
import {
  applyTagRenameOrMergeToNotes,
  computeReorderedManualOrderPatch,
  deduplicateTagsCaseInsensitive,
  getDescendantFolderIds,
  getFolderBreadcrumbs,
  loadNotesDevicePrefs,
  matchesBuiltinSmartCollection,
  matchesSmartRule,
  normalizeTagName,
  resolveEffectiveNotePrivacy,
  saveNotesDevicePrefs,
  wouldCreateFolderCycle,
} from '../utils/noteOrganization';
import {
  BUILTIN_NOTE_TEMPLATES,
  createNotePayloadFromTemplate,
  createTemplateFromNote,
} from '../utils/noteTemplates';
import {
  clearAllUnlockedNoteSessions,
  detectNoteLockCapabilities,
  getUnlockedCount,
  isNoteUnlockedInMemory,
  markNoteUnlockedInMemory,
} from '../services/noteLockService';
import { cleanupDetachedNoteAttachment } from '../services/noteMediaStorage';
import { dbRowToNote, noteToDbRow } from '../services/noteService';
import { sortNotes } from '../utils/sortUtils';
import {
  clearNotePreviewCache,
  matchesNoteSearch,
  resolveNotePreview,
} from '../utils/notePreview';
import NoteCard from '../components/notes/NoteCard';

function makeNote(overrides: Partial<Note> = {}): Note {
  return {
    id: overrides.id || 'p4-n1',
    userId: overrides.userId || 'user-1',
    title: overrides.title ?? 'Sample Note',
    content: overrides.content ?? 'Body paragraph line.',
    category: overrides.category,
    folderId: overrides.folderId,
    tags: overrides.tags,
    isPinned: overrides.isPinned,
    isFavourite: overrides.isFavourite,
    manualOrder: overrides.manualOrder,
    isArchived: overrides.isArchived,
    isDeleted: overrides.isDeleted,
    isPrivate: overrides.isPrivate,
    isHiddenPreview: overrides.isHiddenPreview,
    isLocked: overrides.isLocked,
    appearance: overrides.appearance,
    attachments: overrides.attachments,
    createdAt: overrides.createdAt || '2026-12-20T09:00:00.000Z',
    updatedAt: overrides.updatedAt || '2026-12-30T09:00:00.000Z',
  };
}

function makeFolder(overrides: Partial<NoteFolder> = {}): NoteFolder {
  return {
    id: overrides.id || 'fld-1',
    name: overrides.name || 'College',
    parentId: overrides.parentId ?? null,
    isPrivate: overrides.isPrivate,
    isDeleted: overrides.isDeleted,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  };
}

describe('Phase 4 — Personalization, Privacy, Smart Organization & Customization', () => {
  beforeEach(() => {
    clearNotePreviewCache();
    clearAllUnlockedNoteSessions();
    saveNotesDevicePrefs({ ...DEFAULT_NOTES_DEVICE_PREFS });
  });

  it('enforces preference order: Privacy/Lock > Per-Note Customization > Global Default > Automatic', () => {
    const richChecklist = makeNote({
      id: 'pref-order',
      title: 'Sprint Actions',
      content: '- [ ] Review PR\n- [x] Run tests',
      category: 'Work',
    });

    // Global Minimal overrides Automatic
    const minimalGlobal = resolveNotePreview(richChecklist, { globalPreviewStyle: 'minimal' });
    expect(minimalGlobal.effectivePreviewStyle).toBe('minimal');
    expect(minimalGlobal.checklist).toBeUndefined();
    expect(minimalGlobal.orderedBlocks).toHaveLength(0);

    // Per-note Rich overrides Global Minimal
    const perNoteRich = resolveNotePreview(
      { ...richChecklist, appearance: { previewStyle: 'rich' } },
      { globalPreviewStyle: 'minimal' }
    );
    expect(perNoteRich.effectivePreviewStyle).toBe('rich');
    expect(perNoteRich.checklist?.total).toBe(2);

    // Visual Hide Preview hides body clearly without pretending to lock
    const hiddenNote = resolveNotePreview({ ...richChecklist, isHiddenPreview: true });
    expect(hiddenNote.isHiddenPreview).toBe(true);
    expect(hiddenNote.isPrivate).toBe(false);
    expect(hiddenNote.plainSummary).toContain('Preview hidden');

    // Locked note overrides BOTH per-note Rich style AND hides sensitive title by default
    const lockedNote = resolveNotePreview(
      { ...richChecklist, isLocked: true, appearance: { previewStyle: 'rich' } },
      { globalPreviewStyle: 'rich', showTitleOnLockedNotes: false }
    );
    expect(lockedNote.isPrivate).toBe(true);
    expect(lockedNote.isLocked).toBe(true);
    expect(lockedNote.displayTitle).toBe('Locked note');
    expect(lockedNote.checklist).toBeUndefined();

    // Optional showTitleOnLockedNotes reveals title while keeping body locked
    const lockedWithTitle = resolveNotePreview(
      { ...richChecklist, isLocked: true },
      { showTitleOnLockedNotes: true }
    );
    expect(lockedWithTitle.displayTitle).toBe('Sprint Actions');
    expect(lockedWithTitle.checklist).toBeUndefined();
  });

  it('supports accent colours, custom Lucide/Emoji icons, custom covers without category change or Vault deletion', async () => {
    const swatch = getNoteAccentSwatch('lavender');
    expect(swatch.label).toBe('Lavender');

    const styledNote = makeNote({
      title: 'Tamil Travel Notes',
      category: 'Travel',
      appearance: {
        colorId: 'lavender',
        colorTreatment: 'border',
        iconType: 'emoji',
        iconName: '✈️',
        cover: {
          source: 'vault',
          vaultId: 'vault-pic-1',
          filePath: 'u1/trip.jpg',
          url: 'https://cdn.example.com/trip.jpg',
          cropMode: 'fill',
          positionY: 40,
        },
      },
    });
    const html = renderToStaticMarkup(<NoteCard note={styledNote} onView={() => {}} onEdit={() => {}} />);
    expect(html).toContain('✈️');
    expect(html).toContain('border-left');
    expect(html).toContain('note-card-cover-banner');
    expect(styledNote.category).toBe('Travel');

    // Removing Vault-backed cover must NEVER delete underlying Vault file
    await expect(
      cleanupDetachedNoteAttachment({
        id: 'vault-pic-1',
        name: 'trip.jpg',
        source: 'vault',
        vaultId: 'vault-pic-1',
        filePath: 'u1/trip.jpg',
      })
    ).resolves.toBeUndefined();
  });

  it('manages nested folders, Unicode/Tamil folder names, breadcrumbs, cycle prevention, and protected folder inheritance', () => {
    const folders: NoteFolder[] = [
      makeFolder({ id: 'f1', name: 'கல்லூரி (College)', parentId: null }),
      makeFolder({ id: 'f2', name: 'Semester 2', parentId: 'f1' }),
      makeFolder({ id: 'f3', name: 'Assignments', parentId: 'f2' }),
      makeFolder({ id: 'f4', name: 'Family Vault', parentId: null, isPrivate: true }),
      makeFolder({ id: 'f5', name: 'Certificates', parentId: 'f4' }),
    ];

    const crumbs = getFolderBreadcrumbs(folders, 'f3');
    expect(crumbs.map((c) => c.name)).toEqual(['கல்லூரி (College)', 'Semester 2', 'Assignments']);

    // Circular relationship prevention: cannot move f1 inside f3 or itself
    expect(wouldCreateFolderCycle(folders, 'f1', 'f3')).toBe(true);
    expect(wouldCreateFolderCycle(folders, 'f2', 'f2')).toBe(true);
    expect(wouldCreateFolderCycle(folders, 'f4', 'f1')).toBe(false);

    // Descendant resolution includes subfolders
    const collegeTree = getDescendantFolderIds(folders, 'f1');
    expect(Array.from(collegeTree)).toEqual(['f1', 'f2', 'f3']);

    // Inherited private protection from ancestor protected folder (f4 -> f5)
    const certNote = makeNote({
      id: 'cert-1',
      title: 'Passport Copy',
      content: 'Secret ID ABC-9912',
      folderId: 'f5',
      isPrivate: false,
    });
    const priv = resolveEffectiveNotePrivacy(certNote, folders);
    expect(priv.inheritedFromPrivateFolder).toBe(true);
    expect(priv.isProtected).toBe(true);
    expect(matchesNoteSearch(certNote, 'ABC-9912', { isProtectedFolder: true })).toBe(false);
  });

  it('normalizes tags, prevents case duplicates, renames/merges cleanly across notes, and filters Tamil tags', () => {
    expect(normalizeTagName('  #தமிழ்   Notes  ')).toBe('தமிழ் Notes');
    expect(deduplicateTagsCaseInsensitive(['Work', ' #work ', 'College', 'தமிழ்'])).toEqual([
      'Work',
      'College',
      'தமிழ்',
    ]);

    const notes = [
      makeNote({ id: 't1', tags: ['Exam', 'Study'] }),
      makeNote({ id: 't2', tags: ['exam', 'Important'] }),
    ];
    const merged = applyTagRenameOrMergeToNotes(notes, 'Exam', 'Revision');
    expect(merged).toHaveLength(2);
    expect(merged[0].tags).toEqual(['Revision', 'Study']);
    expect(merged[1].tags).toEqual(['Revision', 'Important']);
  });

  it('evaluates built-in & custom smart collections without exposing private/locked notes', () => {
    const folders: NoteFolder[] = [makeFolder({ id: 'priv-f', name: 'Private', isPrivate: true })];

    const publicChecklist = makeNote({
      id: 'sc-1',
      title: 'Launch Tasks',
      category: 'Projects',
      content: '- [ ] Deploy\n- [x] Build',
      isPinned: true,
      isFavourite: false,
    });
    const favOnly = makeNote({
      id: 'sc-2',
      title: 'Reference Guide',
      category: 'Study',
      content: 'Clean reference prose',
      isPinned: false,
      isFavourite: true,
    });
    const secretChecklist = makeNote({
      id: 'sc-3',
      title: 'Hidden Vault Checklist',
      content: '- [ ] Secret PIN reset',
      isPrivate: true,
    });

    // Favourites & Pinned remain independent
    expect(matchesBuiltinSmartCollection(publicChecklist, 'pinned', folders)).toBe(true);
    expect(matchesBuiltinSmartCollection(publicChecklist, 'favourites', folders)).toBe(false);
    expect(matchesBuiltinSmartCollection(favOnly, 'favourites', folders)).toBe(true);
    expect(matchesBuiltinSmartCollection(favOnly, 'pinned', folders)).toBe(false);

    // Incomplete checklists includes publicChecklist, NEVER secretChecklist
    expect(matchesBuiltinSmartCollection(publicChecklist, 'incomplete-checklists', folders)).toBe(true);
    expect(matchesBuiltinSmartCollection(secretChecklist, 'incomplete-checklists', folders)).toBe(false);

    // Custom Smart Rule matching all conditions
    const rule: NoteSmartRule = {
      id: 'rule-1',
      name: 'Project preparation',
      matchMode: 'all',
      conditions: [
        { id: 'c1', field: 'category', operator: 'equals', value: 'Projects' },
        { id: 'c2', field: 'checklistState', operator: 'is', value: 'incomplete' },
      ],
      createdAt: '',
      updatedAt: '',
    };
    expect(matchesSmartRule(publicChecklist, rule, folders)).toBe(true);
    expect(matchesSmartRule(favOnly, rule, folders)).toBe(false);
    expect(matchesSmartRule(secretChecklist, rule, folders)).toBe(false);
  });

  it('supports manual ordering without modifying order on temporary sort changes, and clears memory locks cleanly', async () => {
    const a = makeNote({ id: 'o1', title: 'Zebra', manualOrder: 1000 });
    const b = makeNote({ id: 'o2', title: 'Alpha', manualOrder: 2000 });
    const c = makeNote({ id: 'o3', title: 'Beta', manualOrder: 3000 });

    const manualFirst = sortNotes([c, a, b], 'manual');
    expect(manualFirst.map((n) => n.id)).toEqual(['o1', 'o2', 'o3']);

    // Temporary alphabetical sort must not overwrite manualOrder values
    const alphaTemp = sortNotes([c, a, b], 'title_asc');
    expect(alphaTemp.map((n) => n.id)).toEqual(['o2', 'o3', 'o1']);
    expect(sortNotes(alphaTemp, 'manual').map((n) => n.id)).toEqual(['o1', 'o2', 'o3']);

    // Incremental patch reorders via midpoint with minimal write (1 note patched instead of all 3!)
    const patch = computeReorderedManualOrderPatch([a, b, c], 2, 1);
    expect(patch).toHaveLength(1);
    expect(patch[0].id).toBe('o3');
    expect(patch[0].manualOrder).toBe(1500);

    // Memory-only unlock clears cleanly & reports honest lock capabilities when unauthenticated offline
    markNoteUnlockedInMemory('o1', 5);
    expect(isNoteUnlockedInMemory('o1')).toBe(true);
    expect(getUnlockedCount()).toBe(1);
    clearAllUnlockedNoteSessions();
    expect(isNoteUnlockedInMemory('o1')).toBe(false);

    const caps = await detectNoteLockCapabilities({ isAuthenticated: false, hasEmail: false });
    expect(typeof caps.canLockNotes).toBe('boolean');
  });

  it('creates independent notes from built-in/custom templates without copying sensitive attachments or privacy', () => {
    expect(BUILTIN_NOTE_TEMPLATES.length).toBeGreaterThanOrEqual(15);
    const tpl = BUILTIN_NOTE_TEMPLATES.find((t) => t.id === 'meeting-notes')!;
    const noteDraft = createNotePayloadFromTemplate(tpl, { folderId: 'f-work' });
    noteDraft.title = 'Custom Edited Title';
    expect(tpl.title).toBe('Meeting Notes');

    const sensitiveNote = makeNote({
      title: 'Private Tax Note',
      content: '## Deductions',
      isPrivate: true,
      attachments: [{ id: 'a1', name: 'tax.pdf', type: 'application/pdf', size: 5000 }],
    });
    const derivedTpl = createTemplateFromNote(sensitiveNote, 'Tax Checklist Template');
    expect(derivedTpl.name).toBe('Tax Checklist Template');
    expect(derivedTpl.content).toBe('## Deductions');
    expect((derivedTpl as unknown as { attachments?: unknown }).attachments).toBeUndefined();
    expect((derivedTpl as unknown as { isPrivate?: unknown }).isPrivate).toBeUndefined();
  });

  it('persists device preferences, round-trips Phase 4 Supabase note columns, and scales across 1,000 notes', () => {
    saveNotesDevicePrefs({ ...DEFAULT_NOTES_DEVICE_PREFS, density: 'spacious', fontSize: 'lg' });
    const loaded = loadNotesDevicePrefs();
    expect(loaded.density).toBe('spacious');
    expect(loaded.fontSize).toBe('lg');
    expect(DEFAULT_NOTES_ACCOUNT_PREFS.showTitleOnLockedNotes).toBe(false);

    const original = makeNote({
      id: 'db-p4',
      folderId: 'fld-9',
      isFavourite: true,
      manualOrder: 2500,
      isHiddenPreview: true,
      isLocked: false,
      appearance: { colorId: 'mint', colorTreatment: 'tint', previewStyle: 'compact' },
    });
    const dbRow = noteToDbRow(original, 'user-xyz');
    expect(dbRow.folder_id).toBe('fld-9');
    expect(dbRow.is_favourite).toBe(true);
    expect(dbRow.manual_order).toBe(2500);
    expect(dbRow.is_hidden_preview).toBe(true);

    const roundTripped = dbRowToNote({
      id: 'db-p4',
      user_id: 'user-xyz',
      title: original.title,
      content: original.content,
      category: null,
      folder_id: dbRow.folder_id,
      is_pinned: false,
      is_favourite: dbRow.is_favourite,
      manual_order: dbRow.manual_order,
      is_hidden_preview: dbRow.is_hidden_preview,
      is_locked: dbRow.is_locked,
      appearance: dbRow.appearance,
      created_at: original.createdAt,
      updated_at: original.updatedAt,
    });
    expect(roundTripped.folderId).toBe('fld-9');
    expect(roundTripped.isFavourite).toBe(true);
    expect(roundTripped.appearance?.colorId).toBe('mint');

    // Performance check: 1,000 notes across folders, tags & smart collection filter
    const folders = [makeFolder({ id: 'fld-a', name: 'Work' }), makeFolder({ id: 'fld-b', name: 'Personal', parentId: 'fld-a' })];
    const thousand = Array.from({ length: 1000 }, (_, i) =>
      makeNote({
        id: `scale-${i}`,
        title: `Scaled Note #${i}`,
        folderId: i % 2 === 0 ? 'fld-a' : 'fld-b',
        tags: i % 3 === 0 ? ['work', 'priority'] : ['general'],
        isFavourite: i % 5 === 0,
        manualOrder: (i + 1) * 100,
        content: i % 4 === 0 ? '- [ ] Task item' : 'Simple note paragraph',
      })
    );

    const t0 = performance.now();
    const tree = getDescendantFolderIds(folders, 'fld-a');
    const matches = thousand.filter(
      (n) =>
        n.folderId &&
        tree.has(n.folderId) &&
        matchesBuiltinSmartCollection(n, 'favourites', folders)
    );
    const sorted = sortNotes(matches, 'manual');
    const elapsedMs = performance.now() - t0;
    expect(sorted.length).toBe(200);
    expect(elapsedMs).toBeLessThan(350);
  });
});
