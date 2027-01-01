import { format, isToday, isYesterday, parseISO } from 'date-fns';
import type { Note, NoteAttachmentMeta } from '../types';
import type { NotePreviewStyle } from '../types/notesOrganization';
import { sanitizeExternalUrl } from './urlSanitizer';
import { resolveNoteMediaSummary, type NoteMediaSummary } from './mediaPreviewResolver';

export const PREVIEW_ENGINE_VERSION = 2;

export type NoteContentKind =
  | 'plain'
  | 'rich'
  | 'checklist'
  | 'list'
  | 'table'
  | 'code'
  | 'quote'
  | 'recipe'
  | 'meeting'
  | 'shopping'
  | 'expense'
  | 'study'
  | 'journal'
  | 'itinerary'
  | 'link'
  | 'attachment'
  | 'math'
  | 'mixed'
  | 'empty'
  | 'unknown';

export interface InlineSegment {
  type: 'text' | 'bold' | 'italic' | 'code' | 'strike' | 'link' | 'math';
  text: string;
  href?: string;
}

export interface CodeToken {
  type: 'keyword' | 'string' | 'comment' | 'number' | 'operator' | 'plain';
  text: string;
}

export interface NotePreviewChecklistSection {
  heading?: string;
  completed: number;
  total: number;
}

export interface NotePreviewChecklist {
  items: { text: string; checked: boolean; indent?: number }[];
  completed: number;
  total: number;
  sections?: NotePreviewChecklistSection[];
  extraItems?: number;
}

export interface NotePreviewTable {
  headers: string[];
  rows: string[][];
  totalRows: number;
  totalCols: number;
  extraRows: number;
  extraCols: number;
  tableCount: number;
  displayMode: 'grid' | 'stacked';
}

export interface NotePreviewList {
  ordered: boolean;
  items: string[];
  indents?: number[];
  extraItems: number;
}

export interface NotePreviewCode {
  language: string;
  lines: string[];
  tokenizedLines?: CodeToken[][];
  truncated: boolean;
  totalLines: number;
}

export interface NotePreviewQuote {
  text: string;
  attribution?: string;
  extraQuotes?: number;
}

export interface NotePreviewRecipe {
  ingredients: string[];
  extraIngredients: number;
  stepCount: number;
  prepTime?: string;
  firstStep?: string;
}

export interface NotePreviewMeeting {
  dateLabel?: string;
  participantsCount?: number;
  participantsSample?: string[];
  agendaOrHighlights: string[];
  actionItemsCount: number;
  openActionCount: number;
}

export interface NotePreviewShopping {
  items: string[];
  checkedCount: number;
  totalCount: number;
  extraItems: number;
}

export interface NotePreviewExpenseItem {
  label: string;
  amountFormatted: string;
  minorUnits: number;
}

export interface NotePreviewExpense {
  currencySymbol: string;
  currencyCode: string;
  items: NotePreviewExpenseItem[];
  extraItems: number;
  calculatedTotalFormatted?: string;
  userProvidedTotalFormatted?: string;
  totalMismatch?: boolean;
  mixedCurrency?: boolean;
}

export interface NotePreviewItineraryDay {
  dayLabel: string;
  highlights: string[];
}

export interface NotePreviewItinerary {
  days: NotePreviewItineraryDay[];
  totalDays: number;
  extraDays: number;
}

export interface NotePreviewStudy {
  headings: string[];
  keyPoints: string[];
  hasDefinitions: boolean;
  hasQuestions: boolean;
  mathExpressions: string[];
}

export interface NotePreviewJournal {
  entryDateLabel?: string;
  paragraphs: InlineSegment[][];
}

export interface NotePreviewMath {
  expressions: string[];
  extraExpressions: number;
}

export interface NotePreviewAttachmentsSummary {
  total: number;
  imageCount: number;
  documentCount: number;
  audioCount: number;
  otherCount: number;
  primaryThumbnailUrl?: string;
  primaryName?: string;
}

export type NotePreviewBlockType =
  | 'checklist'
  | 'table'
  | 'code'
  | 'quote'
  | 'recipe'
  | 'meeting'
  | 'shopping'
  | 'expense'
  | 'itinerary'
  | 'study'
  | 'journal'
  | 'math'
  | 'list'
  | 'prose'
  | 'link'
  | 'attachment';

export interface NotePreviewLink {
  label: string;
  domain: string;
  url: string;
}

export interface NotePreviewOptions {
  viewMode?: 'grid' | 'list';
  availableWidth?: 'narrow' | 'normal' | 'wide';
  globalPreviewStyle?: NotePreviewStyle;
  isProtectedFolder?: boolean;
  isSessionUnlocked?: boolean;
  showTitleOnLockedNotes?: boolean;
}

export interface NotePreviewModel {
  kind: NoteContentKind;
  secondaryKind?: NoteContentKind;
  effectivePreviewStyle?: NotePreviewStyle;
  displayTitle: string;
  excerptLines: InlineSegment[][];
  plainSummary: string;
  orderedBlocks: NotePreviewBlockType[];
  extraSectionsCount: number;
  extraLinksCount: number;
  checklist?: NotePreviewChecklist;
  table?: NotePreviewTable;
  list?: NotePreviewList;
  code?: NotePreviewCode;
  quote?: NotePreviewQuote;
  recipe?: NotePreviewRecipe;
  meeting?: NotePreviewMeeting;
  shopping?: NotePreviewShopping;
  expense?: NotePreviewExpense;
  itinerary?: NotePreviewItinerary;
  study?: NotePreviewStudy;
  journal?: NotePreviewJournal;
  math?: NotePreviewMath;
  links: NotePreviewLink[];
  attachments: NoteAttachmentMeta[];
  attachmentCount: number;
  attachmentSummary?: NotePreviewAttachmentsSummary;
  media?: NoteMediaSummary;
  isEmpty: boolean;
  isPrivate: boolean;
  isLocked?: boolean;
  isHiddenPreview?: boolean;
}

export interface CategoryAccent {
  name: string;
  dot: string;
  softBg: string;
  border: string;
  text: string;
}

const MAX_CONTENT_SCAN_CHARS = 120_000;
const MAX_LINE_SCAN_COUNT = 2_400;
const MAX_PREVIEW_CACHE_ENTRIES = 400;

const previewCache = new Map<string, NotePreviewModel>();

export function clearNotePreviewCache(): void {
  previewCache.clear();
}

export function getNotePreviewCacheSize(): number {
  return previewCache.size;
}

if (typeof window !== 'undefined') {
  window.addEventListener('lifeos:clear-note-cache', () => {
    clearNotePreviewCache();
  });
}

let cachedGraphemeSegmenter: Intl.Segmenter | null | undefined;

function getGraphemeSegmenter(): Intl.Segmenter | null {
  if (cachedGraphemeSegmenter !== undefined) return cachedGraphemeSegmenter;
  try {
    if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') {
      cachedGraphemeSegmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
    } else {
      cachedGraphemeSegmenter = null;
    }
  } catch {
    cachedGraphemeSegmenter = null;
  }
  return cachedGraphemeSegmenter;
}

export function splitGraphemes(text: string): string[] {
  if (!text) return [];
  const segmenter = getGraphemeSegmenter();
  if (segmenter) {
    const out: string[] = [];
    for (const part of segmenter.segment(text)) {
      out.push(part.segment);
    }
    return out;
  }
  return Array.from(text);
}

export function truncateGraphemes(text: string, maxGraphemes: number, suffix = '…'): string {
  if (!text || maxGraphemes <= 0) return '';
  const clusters = splitGraphemes(text);
  if (clusters.length <= maxGraphemes) return text;
  const keep = suffix ? Math.max(1, maxGraphemes - splitGraphemes(suffix).length) : maxGraphemes;
  return `${clusters.slice(0, keep).join('')}${suffix}`;
}

function fastStringHash(str: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 = (Math.imul(h2, 31) + ch) >>> 0;
  }
  return `${h1.toString(36)}:${h2.toString(36)}:${str.length}`;
}

function buildCacheKey(note: Note, options?: NotePreviewOptions): string {
  const attSig = Array.isArray(note.attachments)
    ? note.attachments.map((a) => `${a.id || ''}:${a.name}:${a.type || ''}:${a.size || 0}`).join('|')
    : '';
  const mode = options?.viewMode || 'grid';
  const width = options?.availableWidth || 'normal';
  const style = note.appearance?.previewStyle || options?.globalPreviewStyle || 'automatic';
  return [
    PREVIEW_ENGINE_VERSION,
    note.userId || '',
    note.id,
    note.updatedAt || '',
    fastStringHash(note.title || ''),
    fastStringHash(note.content || ''),
    attSig,
    mode,
    width,
    style,
    note.isHiddenPreview ? '1' : '0',
    options?.isSessionUnlocked ? '1' : '0',
  ].join('::');
}

const KNOWN_CATEGORY_ACCENTS: Array<{ match: RegExp; accent: Omit<CategoryAccent, 'name'> }> = [
  {
    match: /^general$/i,
    accent: {
      dot: '#a78bfa',
      softBg: 'rgba(167, 139, 250, 0.12)',
      border: 'rgba(167, 139, 250, 0.28)',
      text: 'var(--text-secondary)',
    },
  },
  {
    match: /personal|journal|life|health|reflection/i,
    accent: {
      dot: '#34d399',
      softBg: 'rgba(52, 211, 153, 0.12)',
      border: 'rgba(52, 211, 153, 0.28)',
      text: 'var(--text-secondary)',
    },
  },
  {
    match: /work|career|business|finance|meeting/i,
    accent: {
      dot: '#60a5fa',
      softBg: 'rgba(96, 165, 250, 0.12)',
      border: 'rgba(96, 165, 250, 0.28)',
      text: 'var(--text-secondary)',
    },
  },
  {
    match: /study|learn|english|speaking|interview|placement|research|reading/i,
    accent: {
      dot: '#38bdf8',
      softBg: 'rgba(56, 189, 248, 0.12)',
      border: 'rgba(56, 189, 248, 0.28)',
      text: 'var(--text-secondary)',
    },
  },
  {
    match: /project|idea|creative|travel|recipe|shopping/i,
    accent: {
      dot: '#fbbf24',
      softBg: 'rgba(251, 191, 36, 0.12)',
      border: 'rgba(251, 191, 36, 0.28)',
      text: 'var(--text-secondary)',
    },
  },
  {
    match: /tech|dsa|system|code|dev|algorithm/i,
    accent: {
      dot: '#22d3ee',
      softBg: 'rgba(34, 211, 238, 0.12)',
      border: 'rgba(34, 211, 238, 0.28)',
      text: 'var(--text-secondary)',
    },
  },
  {
    match: /important|urgent|priority|critical/i,
    accent: {
      dot: '#fb7185',
      softBg: 'rgba(251, 113, 133, 0.12)',
      border: 'rgba(251, 113, 133, 0.28)',
      text: 'var(--text-secondary)',
    },
  },
  {
    match: /^uncategorized$/i,
    accent: {
      dot: '#94a3b8',
      softBg: 'rgba(148, 163, 184, 0.1)',
      border: 'rgba(148, 163, 184, 0.24)',
      text: 'var(--text-muted)',
    },
  },
];

const CUSTOM_DOT_PALETTE = [
  '#a78bfa',
  '#34d399',
  '#60a5fa',
  '#38bdf8',
  '#fbbf24',
  '#22d3ee',
  '#fb7185',
  '#c084fc',
];

export function getCategoryAccent(category?: string): CategoryAccent {
  const clean = (category || '').trim() || 'Uncategorized';
  for (const entry of KNOWN_CATEGORY_ACCENTS) {
    if (entry.match.test(clean)) {
      return { name: clean, ...entry.accent };
    }
  }
  let hash = 0;
  for (let i = 0; i < clean.length; i++) {
    hash = (hash * 31 + clean.charCodeAt(i)) >>> 0;
  }
  const dot = CUSTOM_DOT_PALETTE[hash % CUSTOM_DOT_PALETTE.length];
  return {
    name: clean,
    dot,
    softBg: `${dot}1f`,
    border: `${dot}40`,
    text: 'var(--text-secondary)',
  };
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'");
}

function sanitizeInlineHtmlText(fragment: string): string {
  return decodeHtmlEntities(fragment.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
}

function convertHtmlTablesToMarkdown(raw: string): string {
  if (!/<table\b/i.test(raw)) return raw;
  return raw.replace(/<table\b[^>]*>([\s\S]*?)<\/table>/gi, (_full, inner: string) => {
    const rowMatches = inner.match(/<tr\b[^>]*>[\s\S]*?<\/tr>/gi);
    if (!rowMatches || rowMatches.length === 0) return '\n';
    const mdRows: string[] = [];
    let maxCols = 0;
    const parsedRows: { cells: string[]; hasTh: boolean }[] = [];

    for (const rowHtml of rowMatches.slice(0, 40)) {
      const cellMatches = rowHtml.match(/<t[hd]\b[^>]*>[\s\S]*?<\/t[hd]>/gi);
      if (!cellMatches || cellMatches.length === 0) continue;
      const hasTh = /<th\b/i.test(rowHtml);
      const cells = cellMatches.map((c) => sanitizeInlineHtmlText(c).replace(/\|/g, '/'));
      maxCols = Math.max(maxCols, cells.length);
      parsedRows.push({ cells, hasTh });
    }

    if (parsedRows.length === 0 || maxCols < 1) return '\n';
    parsedRows.forEach((row, idx) => {
      const padded = [...row.cells];
      while (padded.length < maxCols) padded.push('');
      mdRows.push(`| ${padded.join(' | ')} |`);
      if (idx === 0) {
        mdRows.push(`| ${Array.from({ length: maxCols }, () => '---').join(' | ')} |`);
      }
    });
    return `\n${mdRows.join('\n')}\n`;
  });
}

function convertHtmlCheckboxes(raw: string): string {
  if (!/<input\b/i.test(raw)) return raw;
  return raw.replace(/<input\b([^>]*?)>/gi, (full, attrs: string) => {
    if (!/type\s*=\s*["']?checkbox["']?/i.test(attrs)) return full;
    const checked = /\bchecked\b/i.test(attrs);
    return checked ? '[x] ' : '[ ] ';
  });
}

function convertHtmlAnchors(raw: string): string {
  if (!/<a\b/i.test(raw)) return raw;
  return raw.replace(
    /<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi,
    (_full, href: string, inner: string) => {
      const label = sanitizeInlineHtmlText(inner);
      const safe = sanitizeExternalUrl(href);
      if (!safe) return label;
      return `[${label || extractHostname(safe)}](${safe})`;
    }
  );
}

function stripUnsafeHtmlOutsideCode(raw: string): string {
  if (!raw || !/[<>]/.test(raw)) return raw;
  const bounded = raw.length > MAX_CONTENT_SCAN_CHARS ? raw.slice(0, MAX_CONTENT_SCAN_CHARS) : raw;
  // Preserve fenced code blocks untouched during HTML stripping
  const parts: string[] = [];
  const fenceRegex = /(```[\s\S]*?```|~~~[\s\S]*?~~~)/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;

  while ((match = fenceRegex.exec(bounded)) !== null) {
    if (match.index > lastIdx) {
      parts.push(cleanHtmlSegment(bounded.slice(lastIdx, match.index)));
    }
    parts.push(match[0]);
    lastIdx = fenceRegex.lastIndex;
  }
  if (lastIdx < bounded.length) {
    parts.push(cleanHtmlSegment(bounded.slice(lastIdx)));
  }
  return parts.join('');
}

function cleanHtmlSegment(segment: string): string {
  if (!/[<>]/.test(segment)) return segment;
  let out = segment
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, ' ')
    .replace(/<(object|embed|noscript)[\s\S]*?<\/\1>/gi, ' ');
  out = convertHtmlTablesToMarkdown(out);
  out = convertHtmlCheckboxes(out);
  out = convertHtmlAnchors(out);
  out = out
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h[1-6]|blockquote|section|article)>/gi, '\n')
    .replace(/<h([1-6])[^>]*>/gi, (_m, lvl: string) => `${'#'.repeat(Number(lvl))} `)
    .replace(/<blockquote[^>]*>/gi, '> ')
    .replace(/<li[^>]*>/gi, '- ')
    .replace(/<t[dh][^>]*>/gi, ' ')
    .replace(/<[^>]+>/g, '');
  return decodeHtmlEntities(out);
}

function extractHostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

function looksLikeLaTeXMath(expr: string): boolean {
  const trimmed = expr.trim();
  if (!trimmed || /^\d/.test(trimmed)) return false;
  return /[=+\-*/^_\\]|sqrt|frac|sum|int|alpha|beta|theta|pi|sigma|delta|infty|lim/i.test(trimmed);
}

export function parseInlineSegments(line: string): InlineSegment[] {
  const cleaned = line
    .replace(/^#{1,6}\s+/, '')
    .replace(/^>\s?/, '')
    .trim();
  if (!cleaned) return [];

  const tokenRegex =
    /(!?\[([^\]]*)\]\(([^)]+)\)|`([^`]+)`|\$\$([^$]+)\$\$|\$([^$\n]+)\$|\*\*([^*]+)\*\*|__([^_]+)__|~~([^~]+)~~|\*([^*]+)\*|https?:\/\/[^\s<>)"]+)/g;
  const segments: InlineSegment[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(cleaned)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ type: 'text', text: cleaned.slice(lastIndex, match.index) });
    }
    const token = match[0];
    if (token.startsWith('![')) {
      const alt = (match[2] || 'Image').trim();
      segments.push({ type: 'text', text: alt });
    } else if (token.startsWith('[')) {
      const label = (match[2] || '').trim();
      const safe = sanitizeExternalUrl(match[3] || '');
      if (safe) {
        segments.push({ type: 'link', text: label || extractHostname(safe), href: safe });
      } else {
        segments.push({ type: 'text', text: label || token });
      }
    } else if (match[4] !== undefined) {
      segments.push({ type: 'code', text: match[4] });
    } else if (match[5] !== undefined) {
      segments.push({ type: 'math', text: match[5].trim() });
    } else if (match[6] !== undefined) {
      if (looksLikeLaTeXMath(match[6])) {
        segments.push({ type: 'math', text: match[6].trim() });
      } else {
        segments.push({ type: 'text', text: token });
      }
    } else if (match[7] !== undefined || match[8] !== undefined) {
      segments.push({ type: 'bold', text: match[7] ?? match[8] });
    } else if (match[9] !== undefined) {
      segments.push({ type: 'strike', text: match[9] });
    } else if (match[10] !== undefined) {
      segments.push({ type: 'italic', text: match[10] });
    } else if (token.startsWith('http://') || token.startsWith('https://')) {
      const cleanUrl = token.replace(/[.,;:!?]+$/, '');
      const safe = sanitizeExternalUrl(cleanUrl);
      if (safe) {
        segments.push({ type: 'link', text: extractHostname(safe), href: safe });
      } else {
        segments.push({ type: 'text', text: token });
      }
    }
    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < cleaned.length) {
    segments.push({ type: 'text', text: cleaned.slice(lastIndex) });
  }
  return segments;
}

function segmentsToPlainText(segments: InlineSegment[]): string {
  return segments.map((s) => s.text).join('').trim();
}

interface ParsedFencedBlock {
  startLine: number;
  endLine: number;
  language: string;
  lines: string[];
}

interface SplitContentResult {
  allLines: string[];
  codeBlocks: ParsedFencedBlock[];
  nonCodeLines: { line: string; originalLineIndex: number }[];
}

function splitContentByCodeFences(cleanedText: string): SplitContentResult {
  const normalized = cleanedText.replace(/\r\n/g, '\n');
  const rawLines = normalized.split('\n');
  const lines = rawLines.length > MAX_LINE_SCAN_COUNT ? rawLines.slice(0, MAX_LINE_SCAN_COUNT) : rawLines;

  const codeBlocks: ParsedFencedBlock[] = [];
  const nonCodeLines: { line: string; originalLineIndex: number }[] = [];

  let inFence = false;
  let fenceMarker = '```';
  let currentLang = 'code';
  let currentStart = 0;
  let buffer: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!inFence) {
      const openBacktick = /^```([a-zA-Z0-9_+-]*)(?:\s.*)?$/.exec(trimmed);
      const openTilde = /^~~~([a-zA-Z0-9_+-]*)(?:\s.*)?$/.exec(trimmed);
      const match = openBacktick || openTilde;
      if (match) {
        inFence = true;
        fenceMarker = openTilde ? '~~~' : '```';
        currentLang = (match[1] || 'code').trim().toLowerCase() || 'code';
        currentStart = i;
        buffer = [];
        continue;
      }
      nonCodeLines.push({ line, originalLineIndex: i });
    } else {
      if (trimmed.startsWith(fenceMarker) && trimmed.replace(new RegExp(fenceMarker[0], 'g'), '').trim() === '') {
        codeBlocks.push({
          startLine: currentStart,
          endLine: i,
          language: currentLang,
          lines: buffer,
        });
        inFence = false;
        buffer = [];
      } else {
        buffer.push(line);
      }
    }
  }

  // Handle unclosed trailing code fence safely
  if (inFence && buffer.length > 0) {
    codeBlocks.push({
      startLine: currentStart,
      endLine: lines.length - 1,
      language: currentLang,
      lines: buffer,
    });
  }

  return { allLines: lines, codeBlocks, nonCodeLines };
}

const CODE_KEYWORDS = new Set([
  'const',
  'let',
  'var',
  'function',
  'return',
  'if',
  'else',
  'for',
  'while',
  'import',
  'export',
  'from',
  'async',
  'await',
  'try',
  'catch',
  'class',
  'interface',
  'type',
  'def',
  'select',
  'where',
  'insert',
  'update',
  'delete',
  'true',
  'false',
  'null',
  'undefined',
  'echo',
]);

export function tokenizeCodeLine(line: string, _language?: string): CodeToken[] {
  const trimmed = line.trim();
  if (!line) return [];
  if (trimmed.startsWith('//') || trimmed.startsWith('#') || trimmed.startsWith('--')) {
    return [{ type: 'comment', text: line }];
  }

  const tokens: CodeToken[] = [];
  const tokenRegex =
    /("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][A-Za-z0-9_]*\b|\/\/.*$|[=><!+-/*|&]+|\s+)/g;
  let lastIndex = 0;
  let m: RegExpExecArray | null;

  while ((m = tokenRegex.exec(line)) !== null) {
    if (m.index > lastIndex) {
      tokens.push({ type: 'plain', text: line.slice(lastIndex, m.index) });
    }
    const t = m[0];
    if (t.startsWith('//')) {
      tokens.push({ type: 'comment', text: t });
    } else if (t.startsWith('"') || t.startsWith("'") || t.startsWith('`')) {
      tokens.push({ type: 'string', text: t });
    } else if (/^\d/.test(t)) {
      tokens.push({ type: 'number', text: t });
    } else if (/^[A-Za-z_]/.test(t)) {
      tokens.push({
        type: CODE_KEYWORDS.has(t.toLowerCase()) ? 'keyword' : 'plain',
        text: t,
      });
    } else if (/^[=><!+-/*|&]+$/.test(t)) {
      tokens.push({ type: 'operator', text: t });
    } else {
      tokens.push({ type: 'plain', text: t });
    }
    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < line.length) {
    tokens.push({ type: 'plain', text: line.slice(lastIndex) });
  }
  return tokens;
}

function extractFencedOrImplicitCode(split: SplitContentResult): {
  code?: NotePreviewCode;
  startLine: number;
  consumedLines: Set<number>;
} {
  const consumedLines = new Set<number>();

  if (split.codeBlocks.length > 0) {
    const first = split.codeBlocks[0];
    const cleanLines = first.lines.filter((l, idx) => !(idx === first.lines.length - 1 && l === ''));
    const maxPreviewLines = 4;
    const sliced = cleanLines.slice(0, maxPreviewLines).map((l) => l.replace(/\s+$/, ''));
    return {
      code: {
        language: first.language,
        lines: sliced,
        tokenizedLines: sliced.map((l) => tokenizeCodeLine(l, first.language)),
        truncated: cleanLines.length > maxPreviewLines || split.codeBlocks.length > 1,
        totalLines: cleanLines.length,
      },
      startLine: first.startLine,
      consumedLines,
    };
  }

  // Detect unfenced shell/terminal or JSON snippet conservatively (avoid prose false positives)
  const cmdRegex = /^\s*(?:\$\s+\S+|>\s*(?:npm|pnpm|yarn|npx|git|docker|kubectl|curl|python|node|cd|ls)\b|(?:npm|pnpm|yarn|npx|git|docker|curl)\s+\S+)/i;
  const cmdLines: { text: string; lineIdx: number }[] = [];
  for (const item of split.nonCodeLines) {
    if (cmdRegex.test(item.line)) {
      cmdLines.push({ text: item.line, lineIdx: item.originalLineIndex });
    } else if (cmdLines.length > 0 && item.line.trim() === '') {
      continue;
    } else if (cmdLines.length > 0) {
      break;
    }
  }

  if (cmdLines.length >= 2) {
    cmdLines.forEach((c) => consumedLines.add(c.lineIdx));
    const sliced = cmdLines.slice(0, 4).map((c) => c.text.replace(/\s+$/, ''));
    return {
      code: {
        language: 'bash',
        lines: sliced,
        tokenizedLines: sliced.map((l) => tokenizeCodeLine(l, 'bash')),
        truncated: cmdLines.length > 4,
        totalLines: cmdLines.length,
      },
      startLine: cmdLines[0].lineIdx,
      consumedLines,
    };
  }

  // JSON object/array standalone check
  const nonEmpty = split.nonCodeLines.filter((item) => item.line.trim() !== '');
  if (
    nonEmpty.length >= 3 &&
    ((nonEmpty[0].line.trim() === '{' && nonEmpty[nonEmpty.length - 1].line.trim() === '}') ||
      (nonEmpty[0].line.trim() === '[' && nonEmpty[nonEmpty.length - 1].line.trim() === ']'))
  ) {
    const joined = nonEmpty.map((x) => x.line).join('\n');
    try {
      JSON.parse(joined);
      nonEmpty.forEach((x) => consumedLines.add(x.originalLineIndex));
      const sliced = nonEmpty.slice(0, 4).map((x) => x.line.replace(/\s+$/, ''));
      return {
        code: {
          language: 'json',
          lines: sliced,
          tokenizedLines: sliced.map((l) => tokenizeCodeLine(l, 'json')),
          truncated: nonEmpty.length > 4,
          totalLines: nonEmpty.length,
        },
        startLine: nonEmpty[0].originalLineIndex,
        consumedLines,
      };
    } catch {
      // Not valid JSON
    }
  }

  return { startLine: Number.MAX_SAFE_INTEGER, consumedLines };
}

function extractLinksFromNonCode(nonCodeLines: { line: string; originalLineIndex: number }[]): {
  links: NotePreviewLink[];
  extraLinksCount: number;
  startLine: number;
} {
  const seen = new Set<string>();
  const allLinks: NotePreviewLink[] = [];
  let firstLine = Number.MAX_SAFE_INTEGER;

  for (const { line, originalLineIndex } of nonCodeLines) {
    const mdRegex = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g;
    let m: RegExpExecArray | null;
    while ((m = mdRegex.exec(line)) !== null) {
      const safe = sanitizeExternalUrl(m[2]);
      if (safe && !seen.has(safe)) {
        seen.add(safe);
        firstLine = Math.min(firstLine, originalLineIndex);
        allLinks.push({
          label: m[1].trim() || extractHostname(safe),
          domain: extractHostname(safe),
          url: safe,
        });
      }
    }

    const rawUrlRegex = /https?:\/\/[^\s<>)"]+/g;
    while ((m = rawUrlRegex.exec(line)) !== null) {
      const rawUrl = m[0].replace(/[.,;:!?]+$/, '');
      const safe = sanitizeExternalUrl(rawUrl);
      if (safe && !seen.has(safe)) {
        seen.add(safe);
        firstLine = Math.min(firstLine, originalLineIndex);
        allLinks.push({
          label: extractHostname(safe),
          domain: extractHostname(safe),
          url: safe,
        });
      }
    }
  }

  return {
    links: allLinks.slice(0, 3),
    extraLinksCount: Math.max(0, allLinks.length - 3),
    startLine: firstLine,
  };
}

function extractChecklistsFromNonCode(
  nonCodeLines: { line: string; originalLineIndex: number }[],
  viewMode: 'grid' | 'list'
): {
  checklist?: NotePreviewChecklist;
  startLine: number;
  consumedLines: Set<number>;
} {
  const checkRegex = /^(\s*)(?:[-*•]\s+)?\[([ xX])\]\s+(.+)$/;
  const headingRegex = /^#{1,6}\s+(.+)$|^([A-Za-z0-9\u0B80-\u0BFF\s/&-]{2,40}):\s*$/;

  const allItems: { text: string; checked: boolean; indent: number; section?: string; lineIdx: number }[] = [];
  const sectionStats = new Map<string, { completed: number; total: number }>();
  const consumedLines = new Set<number>();

  let currentSection: string | undefined;
  let pendingHeadingLineIdx: number | undefined;
  let firstLine = Number.MAX_SAFE_INTEGER;

  for (const { line, originalLineIndex } of nonCodeLines) {
    const chk = checkRegex.exec(line);
    if (chk) {
      firstLine = Math.min(firstLine, originalLineIndex);
      consumedLines.add(originalLineIndex);
      if (pendingHeadingLineIdx !== undefined) {
        consumedLines.add(pendingHeadingLineIdx);
      }
      const indent = Math.min(2, Math.floor((chk[1] || '').replace(/\t/g, '  ').length / 2));
      const checked = chk[2].toLowerCase() === 'x';
      const plain = segmentsToPlainText(parseInlineSegments(chk[3])) || chk[3].trim();
      allItems.push({ text: plain, checked, indent, section: currentSection, lineIdx: originalLineIndex });
      if (currentSection) {
        const prev = sectionStats.get(currentSection) || { completed: 0, total: 0 };
        sectionStats.set(currentSection, {
          completed: prev.completed + (checked ? 1 : 0),
          total: prev.total + 1,
        });
      }
      continue;
    }

    const h = headingRegex.exec(line.trim());
    if (h) {
      currentSection = (h[1] || h[2] || '').trim();
      pendingHeadingLineIdx = originalLineIndex;
    } else if (line.trim()) {
      pendingHeadingLineIdx = undefined;
    }
  }

  if (allItems.length === 0) {
    return { startLine: Number.MAX_SAFE_INTEGER, consumedLines };
  }

  const completed = allItems.filter((i) => i.checked).length;
  const maxVisible = viewMode === 'list' ? 3 : 4;
  // Prioritize showing incomplete items first if there are many completed ones, while preserving original relative order
  const incomplete = allItems.filter((i) => !i.checked);
  const selected =
    allItems.length <= maxVisible
      ? allItems
      : incomplete.length >= maxVisible
        ? incomplete.slice(0, maxVisible)
        : [
            ...allItems.filter((i) => i.checked).slice(0, maxVisible - incomplete.length),
            ...incomplete,
          ].slice(0, maxVisible);

  const sections: NotePreviewChecklistSection[] = [];
  for (const [heading, stat] of sectionStats.entries()) {
    sections.push({ heading, completed: stat.completed, total: stat.total });
  }

  return {
    checklist: {
      items: selected.map((i) => ({ text: i.text, checked: i.checked, indent: i.indent })),
      completed,
      total: allItems.length,
      sections: sections.length > 0 ? sections.slice(0, 3) : undefined,
      extraItems: Math.max(0, allItems.length - selected.length),
    },
    startLine: firstLine,
    consumedLines,
  };
}

function splitMarkdownTableRow(rowLine: string): string[] {
  const trimmed = rowLine.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed
    .split('|')
    .map((c) => segmentsToPlainText(parseInlineSegments(c.trim())));
}

function isMarkdownTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes('|') || !trimmed.includes('-')) return false;
  return /^\|?[\s:|-]+\|$/.test(trimmed) || /^[\s|:-]+$/.test(trimmed);
}

function extractTablesFromNonCode(
  nonCodeLines: { line: string; originalLineIndex: number }[],
  options?: NotePreviewOptions
): {
  table?: NotePreviewTable;
  startLine: number;
  consumedLines: Set<number>;
} {
  const consumedLines = new Set<number>();
  const tables: { headers: string[]; rows: string[][]; startLine: number }[] = [];

  for (let i = 0; i < nonCodeLines.length - 1; i++) {
    const curr = nonCodeLines[i].line.trim();
    const next = nonCodeLines[i + 1].line.trim();

    if (curr.includes('|') && isMarkdownTableSeparator(next)) {
      const headers = splitMarkdownTableRow(curr);
      if (headers.length === 0) continue;
      const tableStart = nonCodeLines[i].originalLineIndex;
      consumedLines.add(nonCodeLines[i].originalLineIndex);
      consumedLines.add(nonCodeLines[i + 1].originalLineIndex);

      const rows: string[][] = [];
      let j = i + 2;
      while (j < nonCodeLines.length) {
        const rowLine = nonCodeLines[j].line.trim();
        if (!rowLine || !rowLine.includes('|') || isMarkdownTableSeparator(rowLine)) break;
        const cells = splitMarkdownTableRow(rowLine);
        if (cells.length > 0) {
          rows.push(cells);
          consumedLines.add(nonCodeLines[j].originalLineIndex);
        }
        j++;
      }

      if (rows.length > 0) {
        tables.push({ headers, rows, startLine: tableStart });
      }
      i = j - 1;
    }
  }

  if (tables.length === 0) {
    return { startLine: Number.MAX_SAFE_INTEGER, consumedLines };
  }

  const primary = tables[0];
  const viewMode = options?.viewMode || 'grid';
  const maxCols = options?.availableWidth === 'narrow' ? 3 : viewMode === 'list' ? 4 : 4;
  const maxRows = viewMode === 'list' ? 2 : 3;

  const totalCols = primary.headers.length;
  const visibleCols = Math.min(totalCols, maxCols);
  const displayMode: 'grid' | 'stacked' =
    options?.availableWidth === 'narrow' && totalCols >= 4 ? 'stacked' : 'grid';

  return {
    table: {
      headers: primary.headers.slice(0, visibleCols),
      rows: primary.rows.slice(0, maxRows).map((r) => {
        const padded = r.slice(0, visibleCols);
        while (padded.length < visibleCols) padded.push('');
        return padded;
      }),
      totalRows: primary.rows.length,
      totalCols,
      extraRows: Math.max(0, primary.rows.length - maxRows),
      extraCols: Math.max(0, totalCols - visibleCols),
      tableCount: tables.length,
      displayMode,
    },
    startLine: primary.startLine,
    consumedLines,
  };
}

function extractQuotesFromNonCode(
  nonCodeLines: { line: string; originalLineIndex: number }[]
): {
  quote?: NotePreviewQuote;
  startLine: number;
  consumedLines: Set<number>;
} {
  const consumedLines = new Set<number>();
  const quoteGroups: { lines: string[]; attribution?: string; startLine: number }[] = [];
  let activeGroup: { lines: string[]; startLine: number; lineIdxs: number[] } | null = null;

  for (let i = 0; i < nonCodeLines.length; i++) {
    const { line, originalLineIndex } = nonCodeLines[i];
    const trimmed = line.trim();
    const bq = /^>\s*(.*)$/.exec(trimmed);
    if (bq) {
      if (!activeGroup) {
        activeGroup = { lines: [], startLine: originalLineIndex, lineIdxs: [] };
      }
      const clean = segmentsToPlainText(parseInlineSegments(bq[1]));
      if (clean) activeGroup.lines.push(clean);
      activeGroup.lineIdxs.push(originalLineIndex);
      consumedLines.add(originalLineIndex);
    } else if (activeGroup) {
      let attribution: string | undefined;
      const attrMatch = /^(?:—|–|--|-)\s*([^\n]{2,60})$/.exec(trimmed);
      if (attrMatch) {
        attribution = attrMatch[1].trim();
        consumedLines.add(originalLineIndex);
      }
      if (activeGroup.lines.length > 0) {
        quoteGroups.push({ lines: activeGroup.lines, attribution, startLine: activeGroup.startLine });
      }
      activeGroup = null;
    }
  }
  if (activeGroup && activeGroup.lines.length > 0) {
    quoteGroups.push({ lines: activeGroup.lines, startLine: activeGroup.startLine });
  }

  if (quoteGroups.length > 0) {
    const first = quoteGroups[0];
    let text = first.lines.join(' ');
    let attribution = first.attribution;
    // Check inline attribution at end of blockquote text e.g. "... — Seneca"
    if (!attribution) {
      const inlineAttr = /^(.*?\S)\s+[—–-]{1,2}\s+([A-Z\u0B80-\u0BFF][^\n]{1,50})$/.exec(text);
      if (inlineAttr) {
        text = inlineAttr[1].trim();
        attribution = inlineAttr[2].trim();
      }
    }
    return {
      quote: {
        text: truncateGraphemes(text, 190),
        attribution,
        extraQuotes: Math.max(0, quoteGroups.length - 1),
      },
      startLine: first.startLine,
      consumedLines,
    };
  }

  // Fallback for attribution-paired quoted thought without `>`
  const nonEmpty = nonCodeLines.filter((x) => x.line.trim() !== '');
  if (nonEmpty.length >= 1 && nonEmpty.length <= 3) {
    const full = nonEmpty.map((x) => x.line.trim()).join(' ');
    const quotedWithAuthor = /^[“"]([^”"]{8,220})[”"]\s*(?:—|–|--|-)\s*([A-Za-z\u0B80-\u0BFF][^\n]{1,50})$/.exec(full);
    if (quotedWithAuthor) {
      nonEmpty.forEach((x) => consumedLines.add(x.originalLineIndex));
      return {
        quote: {
          text: truncateGraphemes(quotedWithAuthor[1].trim(), 190),
          attribution: quotedWithAuthor[2].trim(),
          extraQuotes: 0,
        },
        startLine: nonEmpty[0].originalLineIndex,
        consumedLines,
      };
    }
  }

  return { startLine: Number.MAX_SAFE_INTEGER, consumedLines };
}

interface CurrencyMeta {
  code: string;
  symbol: string;
}

const CURRENCY_TOKEN_REGEX =
  /(?:^|\s)(₹|€|£|\$|¥|Rs\.?|INR|USD|EUR|GBP)\s*([0-9]{1,3}(?:,[0-9]{2,3})*(?:\.[0-9]{1,2})?|[0-9]+(?:\.[0-9]{1,2})?)|([0-9]{1,3}(?:,[0-9]{2,3})*(?:\.[0-9]{1,2})?|[0-9]+(?:\.[0-9]{1,2})?)\s*(INR|USD|EUR|GBP|Rs\.?)(?=\s|$)/i;

function normalizeCurrency(token: string): CurrencyMeta {
  const upper = token.replace(/\.$/, '').toUpperCase();
  switch (upper) {
    case '₹':
    case 'RS':
    case 'INR':
      return { code: 'INR', symbol: '₹' };
    case '$':
    case 'USD':
      return { code: 'USD', symbol: '$' };
    case '€':
    case 'EUR':
      return { code: 'EUR', symbol: '€' };
    case '£':
    case 'GBP':
      return { code: 'GBP', symbol: '£' };
    case '¥':
      return { code: 'JPY', symbol: '¥' };
    default:
      return { code: upper, symbol: token };
  }
}

function formatMinorUnits(minorUnits: number, symbol: string): string {
  const abs = Math.abs(minorUnits);
  const whole = Math.floor(abs / 100);
  const frac = abs % 100;
  const formattedWhole = whole.toLocaleString('en-US');
  const sign = minorUnits < 0 ? '-' : '';
  return frac === 0
    ? `${sign}${symbol}${formattedWhole}`
    : `${sign}${symbol}${formattedWhole}.${String(frac).padStart(2, '0')}`;
}

function extractExpenses(
  nonCodeLines: { line: string; originalLineIndex: number }[],
  title: string
): {
  expense?: NotePreviewExpense;
  startLine: number;
  consumedLines: Set<number>;
} {
  const consumedLines = new Set<number>();
  const items: { label: string; minorUnits: number; formatted: string; currency: CurrencyMeta; lineIdx: number }[] = [];
  const summaryLines: { minorUnits: number; formatted: string; currency: CurrencyMeta; lineIdx: number }[] = [];
  const distinctCurrencies = new Set<string>();

  const hasExpenseContext = /\b(expense|expenses|budget|spending|bill|bills|receipt|cost|ledger|payment)\b/i.test(
    `${title}\n${nonCodeLines.slice(0, 6).map((l) => l.line).join(' ')}`
  );

  for (const { line, originalLineIndex } of nonCodeLines) {
    const trimmed = line.trim().replace(/^[-*•]\s+/, '').replace(/^\[[ xX]\]\s+/, '');
    if (!trimmed) continue;

    // Never confuse dates, phone numbers, URLs, or percentages for expenses
    if (/https?:\/\//i.test(trimmed)) continue;
    if (/^\+?\d[\d\s\-()]{6,}$/.test(trimmed)) continue;

    const match = CURRENCY_TOKEN_REGEX.exec(trimmed);
    if (!match) continue;

    const rawCurr = (match[1] || match[4] || '').trim();
    const rawNum = (match[2] || match[3] || '').replace(/,/g, '');
    if (!rawCurr || !rawNum) continue;

    const parsedFloat = Number(rawNum);
    if (!Number.isFinite(parsedFloat) || parsedFloat < 0 || parsedFloat > 100_000_000) continue;

    const minorUnits = Math.round(parsedFloat * 100);
    const currency = normalizeCurrency(rawCurr);
    distinctCurrencies.add(currency.code);

    const beforeAmount = trimmed.slice(0, match.index).replace(/[:\-–—]+$/, '').trim();
    const afterAmount = trimmed.slice(match.index + match[0].length).replace(/^[:\-–—]+/, '').trim();
    const label = (beforeAmount || afterAmount || '').trim();

    if (/^(?:total|grand total|subtotal|sub-total|net total|balance|amount due|sum)$/i.test(label)) {
      summaryLines.push({
        minorUnits,
        formatted: formatMinorUnits(minorUnits, currency.symbol),
        currency,
        lineIdx: originalLineIndex,
      });
      consumedLines.add(originalLineIndex);
      continue;
    }

    if (!label && !hasExpenseContext) continue;

    items.push({
      label: label || 'Item',
      minorUnits,
      formatted: formatMinorUnits(minorUnits, currency.symbol),
      currency,
      lineIdx: originalLineIndex,
    });
    consumedLines.add(originalLineIndex);
  }

  if (items.length < 2) {
    return { startLine: Number.MAX_SAFE_INTEGER, consumedLines: new Set() };
  }

  const mixedCurrency = distinctCurrencies.size > 1;
  const primaryCurrency = items[0].currency;
  const totalMinorUnits = mixedCurrency
    ? undefined
    : items.reduce((acc, item) => acc + item.minorUnits, 0);

  const calculatedTotalFormatted =
    totalMinorUnits !== undefined
      ? formatMinorUnits(totalMinorUnits, primaryCurrency.symbol)
      : undefined;

  const userSummary = summaryLines[summaryLines.length - 1];
  const totalMismatch =
    Boolean(userSummary && totalMinorUnits !== undefined && userSummary.minorUnits !== totalMinorUnits);

  return {
    expense: {
      currencySymbol: primaryCurrency.symbol,
      currencyCode: primaryCurrency.code,
      items: items.slice(0, 3).map((i) => ({
        label: i.label,
        amountFormatted: i.formatted,
        minorUnits: i.minorUnits,
      })),
      extraItems: Math.max(0, items.length - 3),
      calculatedTotalFormatted,
      userProvidedTotalFormatted: userSummary?.formatted,
      totalMismatch,
      mixedCurrency,
    },
    startLine: items[0].lineIdx,
    consumedLines,
  };
}

function extractRecipe(
  nonCodeLines: { line: string; originalLineIndex: number }[]
): {
  recipe?: NotePreviewRecipe;
  startLine: number;
} {
  let inIngredients = false;
  let inSteps = false;
  let hasExplicitIngredientsSection = false;
  let hasExplicitStepsSection = false;
  let prepTime: string | undefined;
  const ingredients: string[] = [];
  const steps: string[] = [];
  let startLine = Number.MAX_SAFE_INTEGER;

  const unitRegex =
    /\b\d+(?:\.\d+|\/\d+)?\s*(?:cups?|tbsp|tsp|tablespoons?|teaspoons?|grams?|g|kg|ml|l|oz|lbs?|pounds?|cloves?|pinch(?:es)?|slices?|pieces?|pcs)\b/i;

  for (const { line, originalLineIndex } of nonCodeLines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    if (!prepTime) {
      const prepMatch = /\b(?:prep(?:\s*time)?|cook(?:\s*time)?|total\s*time)\s*[:\-]\s*([^\n|]{2,28})/i.exec(trimmed);
      if (prepMatch) {
        prepTime = prepMatch[1].trim();
      }
    }

    if (/^#{0,6}\s*ingredients?\b\s*:?$/i.test(trimmed)) {
      hasExplicitIngredientsSection = true;
      inIngredients = true;
      inSteps = false;
      startLine = Math.min(startLine, originalLineIndex);
      continue;
    }
    if (/^#{0,6}\s*(?:instructions?|directions?|steps?|method|preparation)\b\s*:?$/i.test(trimmed)) {
      hasExplicitStepsSection = true;
      inSteps = true;
      inIngredients = false;
      startLine = Math.min(startLine, originalLineIndex);
      continue;
    }
    if (/^#{1,6}\s+/.test(trimmed)) {
      inIngredients = false;
      inSteps = false;
      continue;
    }

    const bulletOrLine = trimmed.replace(/^[-*•]\s+/, '').replace(/^\d+[.)]\s+/, '').trim();
    if (!bulletOrLine) continue;

    if (inIngredients) {
      ingredients.push(bulletOrLine);
    } else if (inSteps) {
      steps.push(bulletOrLine);
    } else if (unitRegex.test(trimmed) && !CURRENCY_TOKEN_REGEX.test(trimmed)) {
      ingredients.push(bulletOrLine);
      startLine = Math.min(startLine, originalLineIndex);
    } else if (/^\d+[.)]\s+/.test(trimmed) && hasExplicitIngredientsSection) {
      steps.push(bulletOrLine);
    }
  }

  const isRecipe =
    (hasExplicitIngredientsSection && ingredients.length >= 2) ||
    (ingredients.length >= 3 && (hasExplicitStepsSection || steps.length >= 2));

  if (!isRecipe) {
    return { startLine: Number.MAX_SAFE_INTEGER };
  }

  return {
    recipe: {
      ingredients: ingredients.slice(0, 3),
      extraIngredients: Math.max(0, ingredients.length - 3),
      stepCount: steps.length,
      prepTime,
      firstStep: steps[0] ? truncateGraphemes(steps[0], 90) : undefined,
    },
    startLine: startLine === Number.MAX_SAFE_INTEGER ? 0 : startLine,
  };
}

function extractMeeting(
  nonCodeLines: { line: string; originalLineIndex: number }[],
  title: string
): {
  meeting?: NotePreviewMeeting;
  startLine: number;
} {
  let signals = 0;
  let dateLabel: string | undefined;
  const participantsSample: string[] = [];
  const agendaOrHighlights: string[] = [];
  let actionItemsCount = 0;
  let openActionCount = 0;
  let currentSection: 'agenda' | 'actions' | 'notes' | 'none' = 'none';
  let startLine = Number.MAX_SAFE_INTEGER;

  if (/\b(?:meeting|standup|sync|retrospective|retro|1:1|minutes|kickoff|review meeting)\b/i.test(title)) {
    signals++;
  }

  for (const { line, originalLineIndex } of nonCodeLines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    const dateMatch = /^(?:#{0,6}\s*)?(?:date|when)\s*[:\-]\s*([^\n]{3,40})$/i.exec(trimmed);
    if (dateMatch && !dateLabel) {
      dateLabel = dateMatch[1].trim();
      signals++;
      startLine = Math.min(startLine, originalLineIndex);
      continue;
    }

    const attMatch = /^(?:#{0,6}\s*)?(?:attendees?|participants?)\s*[:\-]\s*(.+)$/i.exec(trimmed);
    if (attMatch) {
      const names = attMatch[1]
        .split(/[,;]/)
        .map((n) => n.trim())
        .filter(Boolean);
      participantsSample.push(...names);
      signals++;
      startLine = Math.min(startLine, originalLineIndex);
      continue;
    }

    if (/^(?:#{0,6}\s*)?agenda\b/i.test(trimmed)) {
      currentSection = 'agenda';
      signals++;
      startLine = Math.min(startLine, originalLineIndex);
      continue;
    }
    if (/^(?:#{0,6}\s*)?(?:action\s*items?|next\s*steps?|follow[\s-]*ups?|decisions?)\b/i.test(trimmed)) {
      currentSection = 'actions';
      signals++;
      startLine = Math.min(startLine, originalLineIndex);
      continue;
    }
    if (/^(?:#{0,6}\s*)?(?:notes|discussion|summary)\b/i.test(trimmed)) {
      currentSection = 'notes';
      continue;
    }

    const chk = /^\[([ xX])\]\s+(.+)$/.exec(trimmed.replace(/^[-*•]\s+/, ''));
    if (chk && currentSection === 'actions') {
      actionItemsCount++;
      if (chk[1].toLowerCase() !== 'x') openActionCount++;
      agendaOrHighlights.push(segmentsToPlainText(parseInlineSegments(chk[2])));
      continue;
    }

    const bullet = trimmed.replace(/^[-*•]\s+/, '').replace(/^\d+[.)]\s+/, '').trim();
    if (currentSection === 'actions') {
      actionItemsCount++;
      openActionCount++;
      agendaOrHighlights.push(segmentsToPlainText(parseInlineSegments(bullet)));
    } else if (currentSection === 'agenda' || currentSection === 'notes') {
      agendaOrHighlights.push(segmentsToPlainText(parseInlineSegments(bullet)));
    }
  }

  if (signals < 2) {
    return { startLine: Number.MAX_SAFE_INTEGER };
  }

  return {
    meeting: {
      dateLabel,
      participantsCount: participantsSample.length > 0 ? participantsSample.length : undefined,
      participantsSample: participantsSample.length > 0 ? participantsSample.slice(0, 3) : undefined,
      agendaOrHighlights: agendaOrHighlights.filter(Boolean).slice(0, 3),
      actionItemsCount,
      openActionCount,
    },
    startLine: startLine === Number.MAX_SAFE_INTEGER ? 0 : startLine,
  };
}

function extractItinerary(
  nonCodeLines: { line: string; originalLineIndex: number }[],
  title: string
): {
  itinerary?: NotePreviewItinerary;
  startLine: number;
} {
  const days: { dayLabel: string; highlights: string[]; lineIdx: number }[] = [];
  let activeDay: { dayLabel: string; highlights: string[]; lineIdx: number } | null = null;
  const dayRegex = /^(?:#{0,6}\s*)?(Day\s+\d+(?:\s*[:\-–]\s*[^\n]{1,50})?)\s*:?$/i;
  const inlineDayRegex = /^(?:#{0,6}\s*)?(Day\s+\d+)\s*[:\-–]\s*(.+)$/i;

  for (const { line, originalLineIndex } of nonCodeLines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    const inlineMatch = inlineDayRegex.exec(trimmed);
    const fullMatch = !inlineMatch ? dayRegex.exec(trimmed) : null;

    if (inlineMatch) {
      activeDay = {
        dayLabel: inlineMatch[1].trim(),
        highlights: [segmentsToPlainText(parseInlineSegments(inlineMatch[2]))],
        lineIdx: originalLineIndex,
      };
      days.push(activeDay);
    } else if (fullMatch) {
      activeDay = {
        dayLabel: fullMatch[1].trim(),
        highlights: [],
        lineIdx: originalLineIndex,
      };
      days.push(activeDay);
    } else if (activeDay && !/^#{1,6}\s+/.test(trimmed)) {
      const clean = segmentsToPlainText(
        parseInlineSegments(trimmed.replace(/^[-*•]\s+/, '').replace(/^\d+[.)]\s+/, ''))
      );
      if (clean && activeDay.highlights.length < 2) {
        activeDay.highlights.push(clean);
      }
    }
  }

  const hasTravelContext = /\b(itinerary|trip|travel|flight|hotel|tour|vacation|journey)\b/i.test(title);
  if (days.length < 2 && !(days.length === 1 && hasTravelContext)) {
    return { startLine: Number.MAX_SAFE_INTEGER };
  }

  return {
    itinerary: {
      days: days.slice(0, 3).map((d) => ({ dayLabel: d.dayLabel, highlights: d.highlights })),
      totalDays: days.length,
      extraDays: Math.max(0, days.length - 3),
    },
    startLine: days[0].lineIdx,
  };
}

function extractShoppingList(
  nonCodeLines: { line: string; originalLineIndex: number }[],
  title: string,
  hasChecklist: boolean
): {
  shopping?: NotePreviewShopping;
  startLine: number;
} {
  if (hasChecklist) return { startLine: Number.MAX_SAFE_INTEGER };
  const allText = `${title}\n${nonCodeLines.slice(0, 4).map((l) => l.line).join('\n')}`;
  const hasShoppingCue =
    /\b(shopping\s*list|groceries|grocery|supermarket|to\s*buy|market\s*list|pantry)\b|பொருட்கள்|மளிகை|வாங்க வேண்டிய/i.test(
      allText
    );
  if (!hasShoppingCue) return { startLine: Number.MAX_SAFE_INTEGER };

  const items: string[] = [];
  let startLine = Number.MAX_SAFE_INTEGER;
  for (const { line, originalLineIndex } of nonCodeLines) {
    const trimmed = line.trim();
    if (!trimmed || /^#{1,6}\s+/.test(trimmed)) continue;
    const itemMatch = /^(?:[-*•]|\d+[.)])\s+(.+)$/.exec(trimmed);
    const val = itemMatch
      ? segmentsToPlainText(parseInlineSegments(itemMatch[1]))
      : items.length > 0 || trimmed.length <= 42
        ? segmentsToPlainText(parseInlineSegments(trimmed))
        : '';
    if (val) {
      startLine = Math.min(startLine, originalLineIndex);
      items.push(val);
    }
  }

  if (items.length < 2) return { startLine: Number.MAX_SAFE_INTEGER };

  return {
    shopping: {
      items: items.slice(0, 4),
      checkedCount: 0,
      totalCount: items.length,
      extraItems: Math.max(0, items.length - 4),
    },
    startLine,
  };
}

function extractMathExpressions(nonCodeLines: { line: string; originalLineIndex: number }[]): {
  math?: NotePreviewMath;
  startLine: number;
} {
  const expressions: string[] = [];
  let startLine = Number.MAX_SAFE_INTEGER;

  for (const { line, originalLineIndex } of nonCodeLines) {
    const blockRegex = /\$\$([\s\S]+?)\$\$/g;
    let m: RegExpExecArray | null;
    while ((m = blockRegex.exec(line)) !== null) {
      const expr = m[1].trim();
      if (expr) {
        expressions.push(expr);
        startLine = Math.min(startLine, originalLineIndex);
      }
    }

    const inlineRegex = /\$([^$\n]+)\$/g;
    while ((m = inlineRegex.exec(line)) !== null) {
      const expr = m[1].trim();
      if (looksLikeLaTeXMath(expr) && !expressions.includes(expr)) {
        expressions.push(expr);
        startLine = Math.min(startLine, originalLineIndex);
      }
    }
  }

  if (expressions.length === 0) return { startLine: Number.MAX_SAFE_INTEGER };
  return {
    math: {
      expressions: expressions.slice(0, 2),
      extraExpressions: Math.max(0, expressions.length - 2),
    },
    startLine,
  };
}

function extractStudyNote(
  nonCodeLines: { line: string; originalLineIndex: number }[],
  title: string,
  math?: NotePreviewMath
): {
  study?: NotePreviewStudy;
  startLine: number;
} {
  const headings: string[] = [];
  const keyPoints: string[] = [];
  let hasDefinitions = false;
  let hasQuestions = false;
  let startLine = Number.MAX_SAFE_INTEGER;

  for (const { line, originalLineIndex } of nonCodeLines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const h = /^#{1,6}\s+(.+)$/.exec(trimmed);
    if (h) {
      headings.push(segmentsToPlainText(parseInlineSegments(h[1])));
      startLine = Math.min(startLine, originalLineIndex);
      continue;
    }
    if (/^(?:\*\*)?(?:definition|concept|formula|theorem|note|summary|example)(?:\*\*)?\s*:/i.test(trimmed)) {
      hasDefinitions = true;
      keyPoints.push(segmentsToPlainText(parseInlineSegments(trimmed)));
      startLine = Math.min(startLine, originalLineIndex);
      continue;
    }
    if (/^(?:\*\*)?(?:q\d*|question|why|how|answer|a)\s*[:?]/i.test(trimmed)) {
      hasQuestions = true;
      keyPoints.push(segmentsToPlainText(parseInlineSegments(trimmed)));
      startLine = Math.min(startLine, originalLineIndex);
    }
  }

  const studyCue = /\b(study|lecture|chapter|revision|notes|exam|syllabus|biology|physics|chemistry|calculus|history|theorem)\b/i.test(
    title
  );
  const signals =
    (headings.length >= 2 ? 1 : 0) +
    (hasDefinitions ? 1 : 0) +
    (hasQuestions ? 1 : 0) +
    (math && math.expressions.length > 0 ? 1 : 0) +
    (studyCue ? 1 : 0);

  if (signals < 2) return { startLine: Number.MAX_SAFE_INTEGER };

  return {
    study: {
      headings: headings.slice(0, 3),
      keyPoints: keyPoints.slice(0, 3),
      hasDefinitions,
      hasQuestions,
      mathExpressions: math ? math.expressions : [],
    },
    startLine: startLine === Number.MAX_SAFE_INTEGER ? 0 : startLine,
  };
}

function extractJournalNote(
  nonCodeLines: { line: string; originalLineIndex: number }[],
  title: string,
  category?: string
): {
  journal?: NotePreviewJournal;
  startLine: number;
} {
  const joinedHint = `${title} ${category || ''}`;
  const isJournalCue = /\b(journal|diary|reflection|gratitude|daily log)\b/i.test(joinedHint);
  let entryDateLabel: string | undefined;

  for (const { line } of nonCodeLines.slice(0, 3)) {
    const t = line.trim();
    const dateLine = /^(?:date\s*[:\-]\s*)?(\d{4}-\d{2}-\d{2}|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2},?\s*\d{0,4})$/i.exec(
      t
    );
    if (dateLine) {
      entryDateLabel = dateLine[1].trim();
      break;
    }
  }

  if (!isJournalCue && !entryDateLabel) {
    return { startLine: Number.MAX_SAFE_INTEGER };
  }

  const paragraphs: InlineSegment[][] = [];
  for (const { line } of nonCodeLines) {
    const t = line.trim();
    if (!t || (entryDateLabel && t.includes(entryDateLabel))) continue;
    const parsed = parseInlineSegments(t);
    if (parsed.length > 0) paragraphs.push(parsed);
    if (paragraphs.length >= 3) break;
  }

  if (paragraphs.length === 0) return { startLine: Number.MAX_SAFE_INTEGER };
  return {
    journal: {
      entryDateLabel,
      paragraphs,
    },
    startLine: 0,
  };
}

function extractList(
  nonCodeLines: { line: string; originalLineIndex: number }[],
  excludedLines: Set<number>
): {
  list?: NotePreviewList;
  startLine: number;
  consumedLines: Set<number>;
} {
  const bulletRegex = /^(\s*)[-*•]\s+(?!\[[ xX]\])(.+)$/;
  const orderedRegex = /^(\s*)\d+[.)]\s+(.+)$/;
  const items: { text: string; indent: number }[] = [];
  const consumedLines = new Set<number>();
  let ordered = false;
  let started = false;
  let startLine = Number.MAX_SAFE_INTEGER;

  for (const { line, originalLineIndex } of nonCodeLines) {
    if (excludedLines.has(originalLineIndex)) {
      if (started) break;
      continue;
    }
    const oMatch = orderedRegex.exec(line);
    const bMatch = bulletRegex.exec(line);
    if (oMatch) {
      if (!started) ordered = true;
      started = true;
      startLine = Math.min(startLine, originalLineIndex);
      consumedLines.add(originalLineIndex);
      const indent = Math.min(2, Math.floor((oMatch[1] || '').replace(/\t/g, '  ').length / 2));
      items.push({ text: segmentsToPlainText(parseInlineSegments(oMatch[2])), indent });
    } else if (bMatch) {
      started = true;
      startLine = Math.min(startLine, originalLineIndex);
      consumedLines.add(originalLineIndex);
      const indent = Math.min(2, Math.floor((bMatch[1] || '').replace(/\t/g, '  ').length / 2));
      items.push({ text: segmentsToPlainText(parseInlineSegments(bMatch[2])), indent });
    } else if (started && line.trim() === '') {
      continue;
    } else if (started) {
      break;
    }
  }

  if (items.length < 2) {
    return { startLine: Number.MAX_SAFE_INTEGER, consumedLines: new Set() };
  }

  const maxVisible = 4;
  return {
    list: {
      ordered,
      items: items.slice(0, maxVisible).map((i) => i.text),
      indents: items.slice(0, maxVisible).map((i) => i.indent),
      extraItems: Math.max(0, items.length - maxVisible),
    },
    startLine,
    consumedLines,
  };
}

function summarizeAttachments(attachments: NoteAttachmentMeta[]): NotePreviewAttachmentsSummary | undefined {
  if (!attachments || attachments.length === 0) return undefined;
  let imageCount = 0;
  let documentCount = 0;
  let audioCount = 0;
  let otherCount = 0;
  let primaryThumbnailUrl: string | undefined;

  for (const att of attachments) {
    const mime = (att.type || '').toLowerCase();
    const name = (att.name || '').toLowerCase();
    if (mime.startsWith('image/') || /\.(png|jpe?g|gif|webp|svg|avif)$/.test(name)) {
      imageCount++;
      if (!primaryThumbnailUrl && att.thumbnailUrl) {
        const safeThumb = sanitizeExternalUrl(att.thumbnailUrl);
        if (safeThumb || att.thumbnailUrl.startsWith('data:image/')) {
          primaryThumbnailUrl = att.thumbnailUrl;
        }
      }
    } else if (mime.startsWith('audio/') || /\.(mp3|wav|m4a|ogg|opus|flac)$/.test(name)) {
      audioCount++;
    } else if (mime.includes('pdf') || mime.includes('word') || /\.(pdf|docx?|txt|csv|xlsx?|pptx?)$/.test(name)) {
      documentCount++;
    } else {
      otherCount++;
    }
  }

  return {
    total: attachments.length,
    imageCount,
    documentCount,
    audioCount,
    otherCount,
    primaryThumbnailUrl,
    primaryName: attachments[0]?.name,
  };
}

export function getNoteDisplayTitle(note: Pick<Note, 'title' | 'content' | 'isPrivate'>): string {
  const rawTitle = (note.title || '').trim();
  if (rawTitle) return rawTitle;
  if (note.isPrivate) return 'Protected note';

  const normalized = stripUnsafeHtmlOutsideCode(note.content || '');
  const lines = normalized.split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (/^```|^~~~/.test(trimmed)) continue;
    if (isMarkdownTableSeparator(trimmed)) continue;
    const plain = segmentsToPlainText(
      parseInlineSegments(
        trimmed
          .replace(/^\s*(?:[-*•]\s+)?\[([ xX])\]\s+/, '')
          .replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '')
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .replace(/\|/g, ' · ')
      )
    );
    if (plain) return truncateGraphemes(plain, 96, '');
  }
  return 'Untitled note';
}

export function resolveNotePreview(note: Note, options?: NotePreviewOptions): NotePreviewModel {
  const attachments = Array.isArray(note.attachments) ? note.attachments.map((a) => ({ ...a })) : [];
  const attachmentCount = attachments.length;
  const attachmentSummary = summarizeAttachments(attachments);

  const isLocked = Boolean(note.isLocked);
  const isPrivateFlag = Boolean(note.isPrivate || options?.isProtectedFolder);
  const isProtected = (isLocked || isPrivateFlag) && !options?.isSessionUnlocked;

  const displayTitle =
    isLocked && !options?.isSessionUnlocked && !options?.showTitleOnLockedNotes
      ? 'Locked note'
      : getNoteDisplayTitle(note);

  // 1. Strict privacy / lock gate BEFORE parsing or caching
  if (isProtected) {
    return {
      kind: 'unknown',
      effectivePreviewStyle: 'hidden',
      displayTitle,
      excerptLines: [],
      plainSummary: isLocked
        ? 'Locked note — authenticate to view'
        : 'Private note — open to view details',
      orderedBlocks: [],
      extraSectionsCount: 0,
      extraLinksCount: 0,
      links: [],
      attachments: [],
      attachmentCount: 0,
      isEmpty: false,
      isPrivate: true,
      isLocked,
    };
  }

  // Determine effective preview style: Individual customization -> Global default -> Automatic
  const effectiveStyle: NotePreviewStyle =
    note.isHiddenPreview
      ? 'hidden'
      : note.appearance?.previewStyle && note.appearance.previewStyle !== 'automatic'
        ? note.appearance.previewStyle
        : options?.globalPreviewStyle || 'automatic';

  // 2. Visual Hide Preview (distinct from authentication lock)
  if (effectiveStyle === 'hidden') {
    return {
      kind: 'unknown',
      effectivePreviewStyle: 'hidden',
      displayTitle,
      excerptLines: [],
      plainSummary: 'Preview hidden — open to view',
      orderedBlocks: [],
      extraSectionsCount: 0,
      extraLinksCount: 0,
      links: [],
      attachments,
      attachmentCount,
      isEmpty: false,
      isPrivate: false,
      isHiddenPreview: true,
    };
  }

  const cacheKey = buildCacheKey(note, options);
  const cached = previewCache.get(cacheKey);
  if (cached) {
    previewCache.delete(cacheKey);
    previewCache.set(cacheKey, cached);
    return cached;
  }

  const rawContent = note.content || '';
  const cleanedRaw = stripUnsafeHtmlOutsideCode(rawContent.replace(/\r\n/g, '\n'));

  if (!cleanedRaw.trim() && attachmentCount === 0) {
    const emptyModel: NotePreviewModel = {
      kind: 'empty',
      displayTitle,
      excerptLines: [],
      plainSummary: '',
      orderedBlocks: [],
      extraSectionsCount: 0,
      extraLinksCount: 0,
      links: [],
      attachments: [],
      attachmentCount: 0,
      isEmpty: true,
      isPrivate: false,
    };
    saveToPreviewCache(cacheKey, emptyModel);
    return emptyModel;
  }

  if (!cleanedRaw.trim() && attachmentCount > 0) {
    const media = resolveNoteMediaSummary(note, []);
    const attModel: NotePreviewModel = {
      kind: 'attachment',
      displayTitle,
      excerptLines: [],
      plainSummary: attachments.map((a) => a.name).join(', '),
      orderedBlocks: ['attachment'],
      extraSectionsCount: 0,
      extraLinksCount: 0,
      links: [],
      attachments,
      attachmentCount,
      attachmentSummary,
      media,
      isEmpty: false,
      isPrivate: false,
    };
    saveToPreviewCache(cacheKey, attModel);
    return attModel;
  }

  const viewMode = options?.viewMode || 'grid';
  const split = splitContentByCodeFences(cleanedRaw);

  const codeRes = extractFencedOrImplicitCode(split);
  const tableRes = extractTablesFromNonCode(split.nonCodeLines, options);
  const checkRes = extractChecklistsFromNonCode(split.nonCodeLines, viewMode);
  const quoteRes = extractQuotesFromNonCode(split.nonCodeLines);
  const linksRes = extractLinksFromNonCode(split.nonCodeLines);
  const mathRes = extractMathExpressions(split.nonCodeLines);

  const excludedForList = new Set<number>([
    ...codeRes.consumedLines,
    ...tableRes.consumedLines,
    ...checkRes.consumedLines,
    ...quoteRes.consumedLines,
  ]);

  const expenseRes =
    !tableRes.table && !codeRes.code
      ? extractExpenses(split.nonCodeLines, displayTitle)
      : { startLine: Number.MAX_SAFE_INTEGER, consumedLines: new Set<number>() };

  const recipeRes =
    !tableRes.table && !codeRes.code && !expenseRes.expense
      ? extractRecipe(split.nonCodeLines)
      : { startLine: Number.MAX_SAFE_INTEGER };

  const itineraryRes =
    !tableRes.table && !codeRes.code && !expenseRes.expense && !recipeRes.recipe
      ? extractItinerary(split.nonCodeLines, displayTitle)
      : { startLine: Number.MAX_SAFE_INTEGER };

  const meetingRes =
    !codeRes.code && !recipeRes.recipe && !expenseRes.expense && !itineraryRes.itinerary
      ? extractMeeting(split.nonCodeLines, displayTitle)
      : { startLine: Number.MAX_SAFE_INTEGER };

  const shoppingRes =
    !tableRes.table && !codeRes.code && !expenseRes.expense && !recipeRes.recipe && !meetingRes.meeting
      ? extractShoppingList(split.nonCodeLines, displayTitle, Boolean(checkRes.checklist))
      : { startLine: Number.MAX_SAFE_INTEGER };

  const listRes =
    !checkRes.checklist && !recipeRes.recipe && !expenseRes.expense && !itineraryRes.itinerary
      ? extractList(split.nonCodeLines, excludedForList)
      : { startLine: Number.MAX_SAFE_INTEGER, consumedLines: new Set<number>() };

  const studyRes =
    !codeRes.code && !recipeRes.recipe && !expenseRes.expense && !meetingRes.meeting && !itineraryRes.itinerary
      ? extractStudyNote(split.nonCodeLines, displayTitle, mathRes.math)
      : { startLine: Number.MAX_SAFE_INTEGER };

  const journalRes =
    !codeRes.code &&
    !tableRes.table &&
    !checkRes.checklist &&
    !recipeRes.recipe &&
    !expenseRes.expense &&
    !meetingRes.meeting &&
    !itineraryRes.itinerary &&
    !listRes.list
      ? extractJournalNote(split.nonCodeLines, displayTitle, note.category)
      : { startLine: Number.MAX_SAFE_INTEGER };

  // Build readable prose/excerpt lines outside structured blocks
  const proseExcluded = new Set<number>([
    ...codeRes.consumedLines,
    ...tableRes.consumedLines,
    ...checkRes.consumedLines,
    ...quoteRes.consumedLines,
    ...listRes.consumedLines,
    ...expenseRes.consumedLines,
  ]);

  let firstProseLine = Number.MAX_SAFE_INTEGER;
  const proseLines: InlineSegment[][] = [];
  for (const { line, originalLineIndex } of split.nonCodeLines) {
    if (proseExcluded.has(originalLineIndex)) continue;
    const t = line.trim();
    if (!t || /^[-*_]{3,}$/.test(t)) continue;
    if (isMarkdownTableSeparator(t) || t.startsWith('|')) continue;
    const strippedBullet = t.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '');
    const parsed = parseInlineSegments(strippedBullet);
    if (parsed.length > 0 && segmentsToPlainText(parsed)) {
      firstProseLine = Math.min(firstProseLine, originalLineIndex);
      proseLines.push(parsed);
    }
    if (proseLines.length >= 4) break;
  }

  const hasRichFormatting = /(^#{1,6}\s+|\*\*[^*]+\*\*|~~[^~]+~~|^>\s|`[^`]+`)/m.test(
    split.nonCodeLines.map((l) => l.line).join('\n')
  );

  // Determine ordered blocks by reading position
  const positionedBlocks: { type: NotePreviewBlockType; pos: number }[] = [];
  if (expenseRes.expense) positionedBlocks.push({ type: 'expense', pos: expenseRes.startLine });
  if (recipeRes.recipe) positionedBlocks.push({ type: 'recipe', pos: recipeRes.startLine });
  if (itineraryRes.itinerary) positionedBlocks.push({ type: 'itinerary', pos: itineraryRes.startLine });
  if (meetingRes.meeting) positionedBlocks.push({ type: 'meeting', pos: meetingRes.startLine });
  if (tableRes.table) positionedBlocks.push({ type: 'table', pos: tableRes.startLine });
  if (checkRes.checklist) positionedBlocks.push({ type: 'checklist', pos: checkRes.startLine });
  if (codeRes.code) positionedBlocks.push({ type: 'code', pos: codeRes.startLine });
  if (quoteRes.quote) positionedBlocks.push({ type: 'quote', pos: quoteRes.startLine });
  if (shoppingRes.shopping) {
    positionedBlocks.push({ type: 'shopping', pos: shoppingRes.startLine });
  } else if (listRes.list) {
    positionedBlocks.push({ type: 'list', pos: listRes.startLine });
  }
  if (mathRes.math && !studyRes.study) {
    positionedBlocks.push({ type: 'math', pos: mathRes.startLine });
  }
  if (studyRes.study && positionedBlocks.length === 0) {
    positionedBlocks.push({ type: 'study', pos: studyRes.startLine });
  }
  if (journalRes.journal && positionedBlocks.length === 0) {
    positionedBlocks.push({ type: 'journal', pos: journalRes.startLine });
  }
  if (proseLines.length > 0 && !recipeRes.recipe && !expenseRes.expense && !itineraryRes.itinerary && !meetingRes.meeting) {
    positionedBlocks.push({ type: 'prose', pos: firstProseLine });
  }
  const media = resolveNoteMediaSummary(note, linksRes.links);
  if (linksRes.links.length > 0) positionedBlocks.push({ type: 'link', pos: linksRes.startLine });
  if (attachmentCount > 0 || media.images.length > 0) {
    positionedBlocks.push({ type: 'attachment', pos: Number.MAX_SAFE_INTEGER - 1 });
  }

  positionedBlocks.sort((a, b) => a.pos - b.pos);
  const orderedBlocks = positionedBlocks.map((b) => b.type);

  // Determine semantic primary kind while preserving Phase 1 classification rules
  const coreStructuredCount =
    (checkRes.checklist ? 1 : 0) +
    (tableRes.table ? 1 : 0) +
    (codeRes.code ? 1 : 0) +
    (listRes.list && !shoppingRes.shopping ? 1 : 0) +
    (quoteRes.quote ? 1 : 0);

  let kind: NoteContentKind = 'plain';
  let secondaryKind: NoteContentKind | undefined;

  if (expenseRes.expense) {
    kind = 'expense';
  } else if (recipeRes.recipe) {
    kind = 'recipe';
  } else if (itineraryRes.itinerary) {
    kind = 'itinerary';
  } else if (meetingRes.meeting) {
    kind = checkRes.checklist && coreStructuredCount > 0 && proseLines.length > 1 ? 'meeting' : 'meeting';
  } else if (shoppingRes.shopping && !checkRes.checklist) {
    kind = 'shopping';
  } else if (tableRes.table && (coreStructuredCount === 1 || proseLines.length <= 1)) {
    kind = 'table';
  } else if (checkRes.checklist && coreStructuredCount === 1 && proseLines.length <= 1) {
    kind = 'checklist';
  } else if (codeRes.code && coreStructuredCount === 1 && proseLines.length <= 1) {
    kind = 'code';
  } else if (quoteRes.quote && coreStructuredCount === 1 && proseLines.length <= 1) {
    kind = 'quote';
  } else if (listRes.list && coreStructuredCount === 1 && proseLines.length <= 1) {
    kind = 'list';
  } else if (coreStructuredCount > 1 || (coreStructuredCount === 1 && proseLines.length > 1)) {
    kind = 'mixed';
    const firstNonProse = positionedBlocks.find((b) => b.type !== 'prose' && b.type !== 'link' && b.type !== 'attachment');
    if (firstNonProse) {
      secondaryKind = firstNonProse.type as NoteContentKind;
    }
  } else if (studyRes.study) {
    kind = 'study';
  } else if (journalRes.journal) {
    kind = 'journal';
  } else if (linksRes.links.length > 0 && proseLines.length <= 1 && !hasRichFormatting) {
    kind = 'link';
  } else if (mathRes.math && proseLines.length <= 2) {
    kind = 'math';
  } else if (hasRichFormatting) {
    kind = 'rich';
  } else {
    kind = 'plain';
  }

  const plainSummary = proseLines.map(segmentsToPlainText).filter(Boolean).join(' ');
  const extraSectionsCount = Math.max(0, positionedBlocks.length - 2);

  const result: NotePreviewModel = {
    kind,
    secondaryKind,
    effectivePreviewStyle: effectiveStyle,
    displayTitle,
    excerptLines: effectiveStyle === 'minimal' ? [] : proseLines,
    plainSummary: effectiveStyle === 'minimal' ? '' : plainSummary,
    orderedBlocks:
      effectiveStyle === 'minimal'
        ? []
        : effectiveStyle === 'text'
          ? ['prose']
          : orderedBlocks,
    extraSectionsCount,
    extraLinksCount: linksRes.extraLinksCount,
    checklist: effectiveStyle === 'minimal' || effectiveStyle === 'text' ? undefined : checkRes.checklist,
    table: effectiveStyle === 'minimal' || effectiveStyle === 'text' ? undefined : tableRes.table,
    list: effectiveStyle === 'minimal' ? undefined : listRes.list,
    code: effectiveStyle === 'minimal' || effectiveStyle === 'text' ? undefined : codeRes.code,
    quote: effectiveStyle === 'minimal' ? undefined : quoteRes.quote,
    recipe: effectiveStyle === 'minimal' || effectiveStyle === 'text' ? undefined : recipeRes.recipe,
    meeting: effectiveStyle === 'minimal' || effectiveStyle === 'text' ? undefined : meetingRes.meeting,
    shopping: effectiveStyle === 'minimal' ? undefined : shoppingRes.shopping,
    expense: effectiveStyle === 'minimal' || effectiveStyle === 'text' ? undefined : expenseRes.expense,
    itinerary: effectiveStyle === 'minimal' || effectiveStyle === 'text' ? undefined : itineraryRes.itinerary,
    study: effectiveStyle === 'minimal' || effectiveStyle === 'text' ? undefined : studyRes.study,
    journal: effectiveStyle === 'minimal' ? undefined : journalRes.journal,
    math: effectiveStyle === 'minimal' || effectiveStyle === 'text' ? undefined : mathRes.math,
    links: effectiveStyle === 'minimal' || effectiveStyle === 'text' ? [] : linksRes.links,
    attachments,
    attachmentCount,
    attachmentSummary,
    media: effectiveStyle === 'minimal' || effectiveStyle === 'text' ? undefined : media,
    isEmpty: false,
    isPrivate: false,
  };

  saveToPreviewCache(cacheKey, result);
  return result;
}

function saveToPreviewCache(key: string, model: NotePreviewModel): void {
  if (previewCache.size >= MAX_PREVIEW_CACHE_ENTRIES) {
    const oldestKey = previewCache.keys().next().value;
    if (oldestKey !== undefined) {
      previewCache.delete(oldestKey);
    }
  }
  previewCache.set(key, model);
}

export function getNoteSearchableText(
  note: Note,
  options?: { isProtectedFolder?: boolean; showTitleOnLockedNotes?: boolean }
): string {
  const isProtected = Boolean(note.isPrivate || note.isLocked || options?.isProtectedFolder);
  if (note.isLocked && !options?.showTitleOnLockedNotes) {
    return (note.category || '').toLowerCase();
  }
  const parts: string[] = [note.title || '', note.category || 'Uncategorized'];
  if (!isProtected && !note.isHiddenPreview) {
    if (Array.isArray(note.tags)) {
      parts.push(...note.tags);
    }
    parts.push(note.content || '');
    const split = splitContentByCodeFences(note.content || '');
    const { links } = extractLinksFromNonCode(split.nonCodeLines);
    for (const link of links) {
      parts.push(link.label, link.domain, link.url);
    }
    if (Array.isArray(note.attachments)) {
      for (const att of note.attachments) {
        parts.push(att.name || '', att.type || '');
      }
    }
  }
  return parts.join(' ').toLowerCase();
}

export function matchesNoteSearch(
  note: Note,
  rawQuery: string,
  options?: { isProtectedFolder?: boolean; showTitleOnLockedNotes?: boolean }
): boolean {
  const trimmed = rawQuery.trim().toLowerCase();
  if (!trimmed) return true;
  const keywords = trimmed.split(/\s+/).filter(Boolean);
  if (keywords.length === 0) return true;
  const searchable = getNoteSearchableText(note, options);
  return keywords.every((kw) => searchable.includes(kw));
}

export function formatNoteDate(isoString?: string): string {
  if (!isoString) return '';
  try {
    const parsed = parseISO(isoString);
    if (Number.isNaN(parsed.getTime())) return isoString.slice(0, 10);
    if (isToday(parsed)) return `Today, ${format(parsed, 'h:mm a')}`;
    if (isYesterday(parsed)) return 'Yesterday';
    return format(parsed, 'MMM d, yyyy');
  } catch {
    return isoString.slice(0, 10);
  }
}

export function buildDuplicatedNotePayload(
  note: Note
): Omit<Note, 'id' | 'createdAt' | 'updatedAt'> {
  const baseTitle = (note.title || '').trim() || 'Untitled note';
  return {
    title: `${baseTitle} (Copy)`,
    content: note.content || '',
    category: note.category,
    folderId: note.folderId,
    isPinned: false,
    isArchived: false,
    isDeleted: false,
    tags: note.tags ? [...note.tags] : undefined,
    attachments: note.attachments ? note.attachments.map((att) => ({ ...att })) : undefined,
    isPrivate: note.isPrivate,
    appearance: note.appearance ? { ...note.appearance } : undefined,
  };
}
