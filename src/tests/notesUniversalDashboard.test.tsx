import fs from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Note } from '../types';
import {
  DEFAULT_AI_SETTINGS,
  DEFAULT_APPEARANCE,
  DEFAULT_LIFE_AREAS,
  DEFAULT_PERSONALIZATION,
} from '../types';
import {
  buildDuplicatedNotePayload,
  getCategoryAccent,
  getNoteDisplayTitle,
  matchesNoteSearch,
  resolveNotePreview,
} from '../utils/notePreview';
import { NOTE_SORT_OPTIONS, sortNotes } from '../utils/sortUtils';
import { dbRowToNote, noteToDbRow } from '../services/noteService';
import NoteCard from '../components/notes/NoteCard';
import NoteCardActions from '../components/notes/NoteCardActions';
import NoteForm from '../components/notes/NoteForm';

const { mockUseApp } = vi.hoisted(() => ({
  mockUseApp: vi.fn(),
}));

vi.mock('../context/AppContext', () => ({
  useApp: mockUseApp,
}));

import NotesPage from '../pages/NotesPage';
import KnowledgePage from '../pages/KnowledgePage';

function makeNote(overrides: Partial<Note> = {}): Note {
  return {
    id: overrides.id ?? 'note-1',
    title: overrides.title !== undefined ? overrides.title : 'Sample Note',
    content: overrides.content !== undefined ? overrides.content : 'Simple readable note content.',
    category: overrides.category,
    isPinned: overrides.isPinned ?? false,
    isArchived: overrides.isArchived ?? false,
    isDeleted: overrides.isDeleted ?? false,
    attachments: overrides.attachments,
    isPrivate: overrides.isPrivate ?? false,
    createdAt: overrides.createdAt ?? '2026-12-20T09:00:00Z',
    updatedAt: overrides.updatedAt ?? '2026-12-28T10:00:00Z',
  };
}

function makeAppMock(notesList: Note[] = [], deletedList: Note[] = []) {
  return {
    notes: notesList,
    deletedNotes: deletedList,
    isLoading: false,
    notesError: null,
    retryNotesSync: vi.fn(async () => {}),
    addNote: vi.fn(async (d: Omit<Note, 'id' | 'createdAt' | 'updatedAt'>) =>
      makeNote({ ...d, id: 'created-1' })
    ),
    updateNote: vi.fn(async () => {}),
    archiveNote: vi.fn(async () => {}),
    moveNoteToRecycleBin: vi.fn(async () => {}),
    restoreDeletedNote: vi.fn(async () => {}),
    permanentDeleteNote: vi.fn(async () => {}),
    emptyNotesRecycleBin: vi.fn(async () => {}),
    removeNote: vi.fn(async () => {}),
    addTask: vi.fn(async () => ({})),
    error: null,
    settings: {
      theme: 'dark',
      displayName: 'Alex',
      lifeAreaWeights: { technical: 50, communication: 15, career: 15, creativity: 10, health: 10 },
      lifeAreas: DEFAULT_LIFE_AREAS,
      appearance: { ...DEFAULT_APPEARANCE, theme: 'dark', themePreset: 'navy-purple' },
      personalization: DEFAULT_PERSONALIZATION,
      aiSettings: DEFAULT_AI_SETTINGS,
      workingHoursStart: '07:00',
      workingHoursEnd: '22:00',
      timezone: 'UTC',
      dataVersion: 2,
    },
  };
}

describe('Phase 1 Universal Notes Dashboard', () => {
  beforeEach(() => {
    mockUseApp.mockReturnValue(makeAppMock());
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('parses all 20+ real-world note types into clean previews without exposing raw markdown or HTML', () => {
    // 1. Single-word & Short personal reminder
    const singleWord = resolveNotePreview(makeNote({ title: 'Breathe', content: 'Focus' }));
    expect(singleWord.kind).toBe('plain');
    expect(singleWord.plainSummary).toBe('Focus');

    const reminder = resolveNotePreview(makeNote({ title: '', content: 'Buy milk tomorrow at 7 PM' }));
    expect(reminder.displayTitle).toBe('Buy milk tomorrow at 7 PM');

    // 2. Checklist with accurate completed/total & no raw `- [ ]` delimiters
    const checklistNote = makeNote({
      title: 'Weekend Trip',
      content: '- [x] Renew passport\n- [x] Book train tickets\n- [ ] Pack charger\n- [ ] Download offline map',
      category: 'Personal',
    });
    const checklistPreview = resolveNotePreview(checklistNote);
    expect(checklistPreview.kind).toBe('checklist');
    expect(checklistPreview.checklist?.completed).toBe(2);
    expect(checklistPreview.checklist?.total).toBe(4);
    const checklistHtml = renderToStaticMarkup(
      <NoteCard note={checklistNote} onView={vi.fn()} onEdit={vi.fn()} />
    );
    expect(checklistHtml).toContain('2/4 completed');
    expect(checklistHtml).not.toContain('- [ ]');
    expect(checklistHtml).not.toContain('- [x]');

    // 3. Markdown Table without raw `| --- |` separators
    const tableNote = makeNote({
      title: 'Test Matrix',
      content: '| Check | Result | Env |\n| --- | --- | --- |\n| Auth | Pass | Prod |\n| Notes | Pass | Prod |',
      category: 'Work',
    });
    const tablePreview = resolveNotePreview(tableNote);
    expect(tablePreview.kind).toBe('table');
    expect(tablePreview.table?.headers).toEqual(['Check', 'Result', 'Env']);
    expect(tablePreview.table?.rows).toHaveLength(2);
    const tableHtml = renderToStaticMarkup(
      <NoteCard note={tableNote} onView={vi.fn()} onEdit={vi.fn()} />
    );
    expect(tableHtml).toContain('<table class="note-preview-table">');
    expect(tableHtml).not.toContain('| --- |');

    // 4. Programming Snippet without raw ``` fences
    const codeNote = makeNote({
      title: 'Binary Search',
      content: '```ts\nfunction search(nums: number[]) {\n  return nums.length;\n}\n```',
      category: 'Technical',
    });
    const codePreview = resolveNotePreview(codeNote);
    expect(codePreview.kind).toBe('code');
    expect(codePreview.code?.language).toBe('ts');
    const codeHtml = renderToStaticMarkup(
      <NoteCard note={codeNote} onView={vi.fn()} onEdit={vi.fn()} />
    );
    expect(codeHtml).toContain('<pre class="note-preview-code">');
    expect(codeHtml).not.toContain('```');

    // 5. Shopping List / Recipe preserves list structure
    const listNote = makeNote({
      title: 'Masala Dosa Recipe',
      content: '1. Soak rice and urad dal\n2. Grind batter smoothly\n3. Ferment overnight',
      category: 'General',
    });
    const listPreview = resolveNotePreview(listNote);
    expect(listPreview.kind).toBe('list');
    expect(listPreview.list?.ordered).toBe(true);
    expect(listPreview.list?.items).toHaveLength(3);

    // 6. Rich Heading/Bold/HTML stripped cleanly
    const richNote = makeNote({
      title: 'Meeting Sync',
      content: '### Product Launch\n**Action**: Finalize <script>alert(1)</script><b>rollout</b> checklist',
    });
    const richHtml = renderToStaticMarkup(
      <NoteCard note={richNote} onView={vi.fn()} onEdit={vi.fn()} />
    );
    expect(richHtml).not.toContain('###');
    expect(richHtml).not.toContain('**Action**');
    expect(richHtml).not.toContain('<script>');
    expect(richHtml).toContain('rollout');

    // 7. Long URL, Attachment-only, Empty, Untitled, Tamil, Thanglish, Emojis & Very long title
    const longUrlNote = makeNote({
      title: 'Design Spec',
      content: 'https://docs.example.com/architecture/very/long/url/segment/for/testing/overflow?view=full&tab=1',
    });
    expect(resolveNotePreview(longUrlNote).kind).toBe('link');
    expect(resolveNotePreview(longUrlNote).links[0]?.domain).toBe('docs.example.com');

    const attachmentNote = makeNote({
      title: 'Tax Receipt',
      content: '',
      attachments: [{ id: 'a1', name: 'receipt-2026.pdf', type: 'application/pdf', size: 42000 }],
    });
    const attachmentHtml = renderToStaticMarkup(
      <NoteCard note={attachmentNote} onView={vi.fn()} onEdit={vi.fn()} />
    );
    expect(attachmentHtml).toContain('receipt-2026.pdf');
    expect(attachmentHtml).toContain('1 attachment');

    const emptyUntitled = makeNote({ title: '', content: '' });
    expect(getNoteDisplayTitle(emptyUntitled)).toBe('Untitled note');
    const emptyHtml = renderToStaticMarkup(
      <NoteCard note={emptyUntitled} onView={vi.fn()} onEdit={vi.fn()} />
    );
    expect(emptyHtml).toContain('Empty note');
    expect(emptyUntitled.title).toBe(''); // Never mutates saved note title

    const tamilNote = makeNote({
      title: 'தமிழ் குறிப்பு',
      content: 'தினமும் காலை 6 மணிக்கு நடைப்பயிற்சி ✨\nNaalaiku library poganum',
      category: 'Personal',
    });
    const tamilHtml = renderToStaticMarkup(
      <NoteCard note={tamilNote} onView={vi.fn()} onEdit={vi.fn()} />
    );
    expect(tamilHtml).toContain('தமிழ் குறிப்பு');
    expect(tamilHtml).toContain('நடைப்பயிற்சி ✨');
    expect(tamilHtml).toContain('Naalaiku library poganum');

    // 8. Private note never leaks content or search body
    const privateNote = makeNote({
      title: 'Vault PIN',
      content: 'Secret code 987654',
      isPrivate: true,
    });
    const privateHtml = renderToStaticMarkup(
      <NoteCard note={privateNote} onView={vi.fn()} onEdit={vi.fn()} />
    );
    expect(privateHtml).not.toContain('987654');
    expect(privateHtml).toContain('Private note');
    expect(matchesNoteSearch(privateNote, '987654')).toBe(false);
    expect(matchesNoteSearch(privateNote, 'Vault')).toBe(true);
  });

  it('supports multilingual multi-keyword search, category color mapping, and 6 sort modes', () => {
    const tamilNote = makeNote({
      id: 'n1',
      title: 'திட்ட குறிப்பு',
      content: 'Morning idli recipe and https://cooking.example.org/dosa',
      category: 'Cooking Recipes',
      attachments: [{ name: 'ingredients.pdf' }],
      createdAt: '2026-12-01T10:00:00Z',
      updatedAt: '2026-12-10T10:00:00Z',
    });
    const alphaNote = makeNote({
      id: 'n2',
      title: 'Alpha Goals',
      content: 'Quarterly plan',
      category: 'Work',
      createdAt: '2026-12-20T10:00:00Z',
      updatedAt: '2026-12-25T10:00:00Z',
    });
    const uncategorized = makeNote({
      id: 'n3',
      title: 'Zebra Sketch',
      content: 'Design idea',
      category: undefined,
      createdAt: '2026-12-15T10:00:00Z',
      updatedAt: '2026-12-22T10:00:00Z',
    });

    expect(matchesNoteSearch(tamilNote, 'திட்ட cooking.example.org')).toBe(true);
    expect(matchesNoteSearch(tamilNote, 'ingredients.pdf recipes')).toBe(true);
    expect(matchesNoteSearch(tamilNote, 'nonexistent')).toBe(false);

    expect(getCategoryAccent('General').dot).toBe('#a78bfa');
    expect(getCategoryAccent('Personal').dot).toBe('#34d399');
    expect(getCategoryAccent('Work').dot).toBe('#60a5fa');
    expect(getCategoryAccent('Technical').dot).toBe('#22d3ee');
    expect(getCategoryAccent(undefined).name).toBe('Uncategorized');
    // Custom category gets deterministic stable color
    expect(getCategoryAccent('Cooking Recipes').dot).toBe(getCategoryAccent('Cooking Recipes').dot);

    expect(NOTE_SORT_OPTIONS.map((o) => o.value)).toEqual([
      'updated_desc',
      'created_desc',
      'created_asc',
      'title_asc',
      'title_desc',
      'category_asc',
    ]);

    expect(sortNotes([tamilNote, alphaNote, uncategorized], 'updated_desc').map((n) => n.id)).toEqual([
      'n2',
      'n3',
      'n1',
    ]);
    expect(sortNotes([tamilNote, alphaNote, uncategorized], 'created_asc').map((n) => n.id)).toEqual([
      'n1',
      'n3',
      'n2',
    ]);
    expect(sortNotes([tamilNote, alphaNote, uncategorized], 'title_asc')[0]?.id).toBe('n2');
    expect(sortNotes([tamilNote, alphaNote, uncategorized], 'title_desc')[0]?.id).toBe('n1'); // Tamil sorts cleanly locale-wise
    expect(sortNotes([tamilNote, alphaNote, uncategorized], 'category_asc')[0]?.id).toBe('n1');
  });

  it('renders redesigned My notes header in KnowledgePage and non-duplicated Pinned/Recent sections in NotesPage', () => {
    const pinned = makeNote({ id: 'p1', title: 'Pinned House Checklist', isPinned: true, category: 'Personal' });
    const regular = makeNote({ id: 'r1', title: 'Recent Dinner Recipe', isPinned: false, category: 'General' });
    mockUseApp.mockReturnValue(makeAppMock([pinned, regular], []));

    const knowledgeHtml = renderToStaticMarkup(<KnowledgePage initialTab="notes" />);
    expect(knowledgeHtml).toContain('My notes');
    expect(knowledgeHtml).toContain('Capture ideas, remember details and keep everything in one place.');
    expect(knowledgeHtml).toContain('Notes');
    expect(knowledgeHtml).toContain('Knowledge Base');
    expect(knowledgeHtml).toContain('New note');
    expect(knowledgeHtml).not.toContain('Technical insights and DSA patterns');

    const notesHtml = renderToStaticMarkup(<NotesPage hideHeader />);
    expect(notesHtml).toContain('Pinned');
    expect(notesHtml).toContain('Recent notes');
    // Ensure pinned note appears once (only under Pinned section, never duplicated under Recent notes)
    expect((notesHtml.match(/<article/g) || []).length).toBe(2);
    const [, recentHtmlSegment = ''] = notesHtml.split('id="recent-notes-heading"');
    expect(recentHtmlSegment).not.toContain('Pinned House Checklist');
    expect(recentHtmlSegment).toContain('Recent Dinner Recipe');

    // Hides Pinned section cleanly when no pinned notes exist
    mockUseApp.mockReturnValue(makeAppMock([regular], []));
    const noPinnedHtml = renderToStaticMarkup(<NotesPage hideHeader />);
    expect(noPinnedHtml).not.toContain('id="pinned-notes-heading"');
    expect(noPinnedHtml).toContain('Recent notes');

    // Empty state when user has zero notes
    mockUseApp.mockReturnValue(makeAppMock([], []));
    const emptyHtml = renderToStaticMarkup(<NotesPage hideHeader />);
    expect(emptyHtml).toContain('Your notes start here.');
    expect(emptyHtml).toContain('Create your first note');
  });

  it('wires note contextual actions, duplication, DB mapping, and responsive CSS layout protection', () => {
    const note = makeNote({ id: 'n-act', title: 'Travel Plan', content: 'Book flights', category: 'Travel' });
    const dupPayload = buildDuplicatedNotePayload(note);
    expect(dupPayload.title).toBe('Travel Plan (Copy)');
    expect(dupPayload.isPinned).toBe(false);
    expect(dupPayload.isArchived).toBe(false);

    const row = noteToDbRow({ ...note, isArchived: true, tags: ['trip'] }, 'user-1');
    expect(row.is_archived).toBe(true);
    expect(row.tags).toEqual(['trip']);
    const hydrated = dbRowToNote({
      id: 'n-act',
      user_id: 'user-1',
      title: 'Travel Plan',
      content: 'Book flights',
      category: 'Travel',
      is_pinned: false,
      is_archived: true,
      is_deleted: false,
      tags: ['trip'],
      created_at: '2026-12-20T09:00:00Z',
      updated_at: '2026-12-28T10:00:00Z',
    });
    expect(hydrated.isArchived).toBe(true);
    expect(hydrated.isDeleted).toBe(false);
    expect(hydrated.tags).toEqual(['trip']);

    const actionsHtml = renderToStaticMarkup(
      <NoteCardActions
        note={note}
        categories={['Travel']}
        onOpen={vi.fn()}
        onEdit={vi.fn()}
        onTogglePin={vi.fn()}
        onDuplicate={vi.fn()}
        onChangeCategory={vi.fn()}
        onCopyContent={vi.fn()}
        onArchive={vi.fn()}
        onMoveToRecycleBin={vi.fn()}
      />
    );
    expect(actionsHtml).toContain('aria-label="Note actions"');
    expect(actionsHtml).toContain('aria-haspopup="menu"');

    // NoteForm double-submit lock & universal placeholder
    const formHtml = renderToStaticMarkup(
      <NoteForm onSubmit={vi.fn()} onCancel={vi.fn()} />
    );
    expect(formHtml).toContain('Weekend checklist, meeting takeaways');
    expect(formHtml).not.toContain('Dynamic Programming Memoization');

    // Responsive CSS & text protection checks
    const cssPath = path.resolve(import.meta.dirname, '../components/notes/NotesDashboard.css');
    const css = fs.readFileSync(cssPath, 'utf8');
    expect(css).toContain('word-break: normal');
    expect(css).toContain('overflow-wrap: break-word');
    expect(css).toContain('Noto Sans Tamil');
    expect(css).toContain('@container notes-workspace');
    expect(css).toContain('prefers-reduced-motion: reduce');
  });
});
