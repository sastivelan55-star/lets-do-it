import { describe, it, expect, beforeEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Note } from '../types';
import {
  clearNotePreviewCache,
  getNotePreviewCacheSize,
  matchesNoteSearch,
  resolveNotePreview,
  splitGraphemes,
  truncateGraphemes,
} from '../utils/notePreview';
import NoteCard from '../components/notes/NoteCard';

function makeNote(overrides: Partial<Note> = {}): Note {
  return {
    id: overrides.id || 'note-1',
    userId: overrides.userId || 'user-1',
    title: overrides.title ?? '',
    content: overrides.content ?? '',
    category: overrides.category,
    isPinned: overrides.isPinned,
    isArchived: overrides.isArchived,
    isDeleted: overrides.isDeleted,
    isPrivate: overrides.isPrivate,
    attachments: overrides.attachments,
    tags: overrides.tags,
    createdAt: overrides.createdAt || '2026-12-20T08:00:00.000Z',
    updatedAt: overrides.updatedAt || '2026-12-30T08:00:00.000Z',
  };
}

describe('Phase 2 — Intelligent Content Recognition & Adaptive Note Previews', () => {
  beforeEach(() => {
    clearNotePreviewCache();
  });

  it('distinguishes empty, untitled, single-word, short reminder, and long-form prose accurately', () => {
    expect(resolveNotePreview(makeNote({ title: '', content: '' })).kind).toBe('empty');

    const untitledShort = resolveNotePreview(makeNote({ title: '', content: 'Call dentist at 4 PM' }));
    expect(untitledShort.displayTitle).toBe('Call dentist at 4 PM');
    expect(untitledShort.kind).toBe('plain');

    const singleWord = resolveNotePreview(makeNote({ title: 'Focus', content: 'Breathe' }));
    expect(singleWord.kind).toBe('plain');
    expect(singleWord.plainSummary).toBe('Breathe');

    const longProse = resolveNotePreview(
      makeNote({
        title: 'Product Principles',
        content:
          'Great productivity software removes friction before asking for structure.\nPeople capture thoughts in messy fragments during busy days.\nPreviews should reflect what is actually written without inventing conclusions.',
      })
    );
    expect(longProse.kind).toBe('plain');
    expect(longProse.excerptLines.length).toBeGreaterThanOrEqual(2);
  });

  it('handles Markdown checklists, HTML checkboxes, nested checklists, multi-section progress, and 50+ items accurately', () => {
    const multiSection = makeNote({
      title: 'Release Launch Checklist',
      content: [
        '## Backend',
        '- [x] Verify API auth',
        '- [ ] Check rate limits',
        '  - [x] Verify 429 headers',
        '## Frontend',
        '- [ ] Run browser sweep',
        '- [x] Build bundle',
      ].join('\n'),
    });
    const p1 = resolveNotePreview(multiSection);
    expect(p1.kind).toBe('checklist');
    expect(p1.checklist?.completed).toBe(3);
    expect(p1.checklist?.total).toBe(5);
    expect(p1.checklist?.sections).toHaveLength(2);

    const htmlCheckboxNote = makeNote({
      title: 'HTML Checklist',
      content:
        '<ul><li><input type="checkbox" checked /> Done step</li><li><input type="checkbox" /> Pending step</li></ul>',
    });
    const p2 = resolveNotePreview(htmlCheckboxNote);
    expect(p2.kind).toBe('checklist');
    expect(p2.checklist?.completed).toBe(1);
    expect(p2.checklist?.total).toBe(2);

    const bigChecklistLines = Array.from({ length: 65 }, (_, i) =>
      i < 20 ? `- [x] Completed task ${i + 1}` : `- [ ] Open task ${i + 1}`
    );
    const pBig = resolveNotePreview(makeNote({ title: 'Sprint 14', content: bigChecklistLines.join('\n') }));
    expect(pBig.checklist?.completed).toBe(20);
    expect(pBig.checklist?.total).toBe(65);
    expect(pBig.checklist?.extraItems).toBe(61);
  });

  it('recognizes Markdown tables, HTML tables, multi-table counts, emoji cells, and narrow stacked fallback without raw pipes', () => {
    const mdTable = makeNote({
      title: 'API Endpoints',
      content: [
        '| Route | Status | Latency | Target | SLA |',
        '| --- | --- | --- | --- | --- |',
        '| /api/health | ✅ Healthy | 12ms | US-East | 99.9% |',
        '| /api/news | ✅ Healthy | 45ms | Global | 99.5% |',
        '| /api/ai | ⏳ Warm | 180ms | EU | 99.0% |',
        '| /api/auth | ✅ Healthy | 19ms | Global | 99.99% |',
      ].join('\n'),
    });

    const gridPreview = resolveNotePreview(mdTable, { viewMode: 'grid', availableWidth: 'normal' });
    expect(gridPreview.kind).toBe('table');
    expect(gridPreview.table?.displayMode).toBe('grid');
    expect(gridPreview.table?.extraCols).toBe(1);
    expect(gridPreview.table?.extraRows).toBe(1);
    expect(gridPreview.table?.rows[0][1]).toContain('✅');

    const narrowPreview = resolveNotePreview(mdTable, { viewMode: 'grid', availableWidth: 'narrow' });
    expect(narrowPreview.table?.displayMode).toBe('stacked');

    const htmlTable = makeNote({
      title: 'HTML + Multi Table',
      content: [
        '<table><tr><th>Item</th><th>Qty</th></tr><tr><td>Apples</td><td>4</td></tr></table>',
        '',
        '| Day | Hours |',
        '| --- | --- |',
        '| Mon | 6 |',
      ].join('\n'),
    });
    const htmlTablePreview = resolveNotePreview(htmlTable);
    expect(htmlTablePreview.kind).toBe('table');
    expect(htmlTablePreview.table?.tableCount).toBe(2);
    expect(htmlTablePreview.table?.headers).toEqual(['Item', 'Qty']);

    const cardHtml = renderToStaticMarkup(<NoteCard note={htmlTable} onView={() => {}} onEdit={() => {}} />);
    expect(cardHtml).toContain('+1 more table');
    expect(cardHtml).not.toContain('| --- |');
  });

  it('prevents code fences containing markdown/checklists/tables from misclassifying and preserves indentation', () => {
    const codeWithMarkdown = makeNote({
      title: 'README Template',
      content: [
        '```markdown',
        '  - [ ] Task inside code fence should not become checklist',
        '  | Fake | Table | Inside | Code |',
        '  | --- | --- | --- | --- |',
        '```',
      ].join('\n'),
    });
    const preview = resolveNotePreview(codeWithMarkdown);
    expect(preview.kind).toBe('code');
    expect(preview.checklist).toBeUndefined();
    expect(preview.table).toBeUndefined();
    expect(preview.code?.lines[0].startsWith('  ')).toBe(true);

    const terminalNote = makeNote({
      title: 'Deploy Steps',
      content: '$ npm run build\n$ npx playwright test\n$ git status',
    });
    const terminalPreview = resolveNotePreview(terminalNote);
    expect(terminalPreview.kind).toBe('code');
    expect(terminalPreview.code?.language).toBe('bash');
  });

  it('distinguishes recipes, shopping lists, meetings, itineraries, quotes, study notes, and journals accurately without false positives', () => {
    const recipe = makeNote({
      title: 'Filter Coffee',
      content: [
        'Prep time: 10 mins',
        '## Ingredients',
        '- 2 tbsp coffee powder',
        '- 150 ml hot water',
        '- 100 ml warm milk',
        '- 1 tsp sugar',
        '## Instructions',
        '1. Brew decoction in brass filter.',
        '2. Froth with hot milk and serve.',
      ].join('\n'),
    });
    const recipePreview = resolveNotePreview(recipe);
    expect(recipePreview.kind).toBe('recipe');
    expect(recipePreview.recipe?.prepTime).toBe('10 mins');
    expect(recipePreview.recipe?.stepCount).toBe(2);
    expect(recipePreview.recipe?.extraIngredients).toBe(1);

    const shopping = makeNote({
      title: 'Weekly Grocery Shopping List',
      content: '- Tomatoes\n- Spinach\n- Oats\n- Curd\n- Green chillies',
    });
    const shoppingPreview = resolveNotePreview(shopping);
    expect(shoppingPreview.kind).toBe('shopping');
    expect(shoppingPreview.shopping?.extraItems).toBe(1);

    const meeting = makeNote({
      title: 'Q1 Roadmap Review',
      content: [
        'Date: Dec 30, 2026',
        'Attendees: Ananya, Karthik, Meera',
        '## Agenda',
        '- Review mobile latency metrics',
        '- Confirm release window',
        '## Action Items',
        '- [ ] Publish benchmark report',
        '- [x] Share design tokens',
      ].join('\n'),
    });
    const meetingPreview = resolveNotePreview(meeting);
    expect(meetingPreview.kind).toBe('meeting');
    expect(meetingPreview.meeting?.dateLabel).toBe('Dec 30, 2026');
    expect(meetingPreview.meeting?.participantsCount).toBe(3);
    expect(meetingPreview.meeting?.actionItemsCount).toBe(2);
    expect(meetingPreview.meeting?.openActionCount).toBe(1);

    const itinerary = makeNote({
      title: 'Ooty Weekend Trip',
      content: [
        'Day 1: Botanical Garden & Boat House',
        '- Arrive via Mettupalayam road',
        'Day 2: Doddabetta Peak & Tea Factory',
        'Day 3: Return drive via Coonoor',
        'Day 4: Rest day at home',
      ].join('\n'),
    });
    const itineraryPreview = resolveNotePreview(itinerary);
    expect(itineraryPreview.kind).toBe('itinerary');
    expect(itineraryPreview.itinerary?.totalDays).toBe(4);
    expect(itineraryPreview.itinerary?.extraDays).toBe(1);

    const quote = makeNote({
      title: 'Design Wisdom',
      content: '> Simplicity is about subtracting the obvious and adding the meaningful.\n— John Maeda',
    });
    const quotePreview = resolveNotePreview(quote);
    expect(quotePreview.kind).toBe('quote');
    expect(quotePreview.quote?.attribution).toBe('John Maeda');

    const study = makeNote({
      title: 'Algorithms Revision Notes',
      content: [
        '## Binary Search',
        'Definition: Divide sorted search space in half each step.',
        '## Complexity',
        '$$T(n) = T(n/2) + O(1)$$',
        'Q: What precondition must hold? Input array must be monotonic.',
      ].join('\n'),
    });
    const studyPreview = resolveNotePreview(study);
    expect(studyPreview.kind).toBe('study');
    expect(studyPreview.study?.hasDefinitions).toBe(true);
    expect(studyPreview.study?.hasQuestions).toBe(true);

    const journal = makeNote({
      title: 'Evening Reflection Journal',
      category: 'Personal',
      content: 'Dec 30, 2026\nTook a quiet evening walk after finishing sprint verification.',
    });
    const journalPreview = resolveNotePreview(journal);
    expect(journalPreview.kind).toBe('journal');
    expect(journalPreview.journal?.entryDateLabel).toBe('Dec 30, 2026');
  });

  it('calculates exact single-currency expense totals without float drift or subtotal double-counting, and rejects false positives', () => {
    const inrExpenses = makeNote({
      title: 'Tea & Snacks Expenses',
      content: [
        'Masala Tea: ₹10.10',
        'Samosa: ₹20.20',
        'Auto fare: ₹145',
        'Bus pass: ₹50',
        'Subtotal: ₹225.30',
      ].join('\n'),
    });
    const inrPreview = resolveNotePreview(inrExpenses);
    expect(inrPreview.kind).toBe('expense');
    expect(inrPreview.expense?.calculatedTotalFormatted).toBe('₹225.30');
    expect(inrPreview.expense?.extraItems).toBe(1);

    const mixedCurrency = makeNote({
      title: 'Trip Bills',
      content: 'Hotel: $120.00\nDinner: ₹850\nTaxi: €25',
    });
    const mixedPreview = resolveNotePreview(mixedCurrency);
    expect(mixedPreview.kind).toBe('expense');
    expect(mixedPreview.expense?.mixedCurrency).toBe(true);
    expect(mixedPreview.expense?.calculatedTotalFormatted).toBeUndefined();

    // Negative cases: dates, phone numbers, and standalone USD values inside prose must NOT misclassify as math or expense
    const phoneAndDates = makeNote({
      title: 'Support Info',
      content: 'Call +91 98765 43210 on 2026-12-30\nReference ID: 882910',
    });
    expect(resolveNotePreview(phoneAndDates).kind).toBe('plain');

    const dollarProse = makeNote({
      title: 'Pricing Idea',
      content: 'Standard tier could be $10 and pro tier $20 per month.',
    });
    expect(resolveNotePreview(dollarProse).kind).toBe('plain');
    expect(resolveNotePreview(dollarProse).math).toBeUndefined();
  });

  it('renders mixed-content notes in reading order and sanitizes unsafe URLs and scripts', () => {
    const mixedNote = makeNote({
      title: 'Architecture Plan',
      content: [
        'Initial latency numbers look solid after indexing.',
        '',
        '```ts',
        'export const TIMEOUT_MS = 3000;',
        '```',
        '',
        '- [x] Add composite index',
        '- [ ] Verify cache eviction',
        '',
        'See [Docs](https://docs.example.com/perf) and [Bad](javascript:alert(1))',
      ].join('\n'),
    });
    const preview = resolveNotePreview(mixedNote);
    expect(preview.kind).toBe('mixed');
    expect(preview.orderedBlocks[0]).toBe('prose');
    expect(preview.orderedBlocks).toContain('code');
    expect(preview.orderedBlocks).toContain('checklist');
    expect(preview.links.every((l) => l.url.startsWith('https://'))).toBe(true);

    const html = renderToStaticMarkup(<NoteCard note={mixedNote} onView={() => {}} onEdit={() => {}} />);
    expect(html).not.toContain('javascript:');
    expect(html).toContain('additional section');
  });

  it('preserves Tamil Unicode grapheme clusters safely and leaves original note objects untouched', () => {
    const tamilWord = 'நடைப்பயிற்சி';
    const clusters = splitGraphemes(tamilWord);
    const truncated = truncateGraphemes('தினமும் காலை நடைப்பயிற்சி செய்ய வேண்டும்', 15);
    expect(clusters.length).toBeGreaterThan(4);
    expect(truncated.endsWith('…')).toBe(true);
    // Ensure code unit check doesn't leave stray combining virama at boundary
    expect(truncated.startsWith('தினமும்')).toBe(true);

    const original = makeNote({
      id: 'immut-1',
      title: 'Tamil Routine',
      content: '- [ ] இன்று வாங்க வேண்டிய பொருட்கள் ₹500\n- [x] காலை நடைப்பயிற்சி',
      attachments: [{ id: 'f1', name: 'audio-note.mp3', type: 'audio/mpeg', size: 12000 }],
    });
    const snapshot = JSON.stringify(original);
    const res = resolveNotePreview(original);
    expect(res.checklist?.total).toBe(2);
    expect(JSON.stringify(original)).toBe(snapshot);
  });

  it('strictly blocks private note content from preview extraction, search, and preview caching', () => {
    const privateNote = makeNote({
      id: 'priv-99',
      title: 'Private Locker',
      content: '- [ ] Secret key ALPHA-999\nCoffee: ₹100\nTaxi: ₹200',
      isPrivate: true,
    });
    const preview = resolveNotePreview(privateNote);
    expect(preview.isPrivate).toBe(true);
    expect(preview.checklist).toBeUndefined();
    expect(preview.expense).toBeUndefined();
    expect(getNotePreviewCacheSize()).toBe(0);
    expect(matchesNoteSearch(privateNote, 'ALPHA-999')).toBe(false);

    const html = renderToStaticMarkup(<NoteCard note={privateNote} onView={() => {}} onEdit={() => {}} />);
    expect(html).not.toContain('ALPHA-999');
    expect(html).toContain('Private note — open to view');
  });

  it('clears preview cache on sign-out event and stays fast across 10, 100, 500, and 1,000 notes', () => {
    const dataset: Note[] = Array.from({ length: 1000 }, (_, i) => {
      const mod = i % 5;
      const content =
        mod === 0
          ? '- [x] Done\n- [ ] Todo\n- [ ] Later'
          : mod === 1
            ? '| A | B |\n| --- | --- |\n| 1 | 2 |'
            : mod === 2
              ? '```js\nconst x = 42;\n```'
              : mod === 3
                ? 'Tea: ₹20\nLunch: ₹180'
                : 'Simple thought with https://example.com';
      return makeNote({
        id: `perf-${i}`,
        title: `Note #${i}`,
        content,
        updatedAt: `2026-12-30T08:00:${String(i % 60).padStart(2, '0')}Z`,
      });
    });

    for (const count of [10, 100, 500, 1000]) {
      clearNotePreviewCache();
      const t0 = performance.now();
      for (let i = 0; i < count; i++) {
        resolveNotePreview(dataset[i]);
      }
      const elapsedMs = performance.now() - t0;
      expect(elapsedMs).toBeLessThan(1500);
    }

    // Bounded LRU cache caps at 400
    expect(getNotePreviewCacheSize()).toBeLessThanOrEqual(400);

    // Sign-out event clears preview cache completely
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('lifeos:clear-note-cache'));
      expect(getNotePreviewCacheSize()).toBe(0);
    }
  });
});
