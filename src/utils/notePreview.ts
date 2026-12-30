import { format, isToday, isYesterday, parseISO } from 'date-fns';
import type { Note, NoteAttachmentMeta } from '../types';
import { sanitizeExternalUrl } from './urlSanitizer';

export type NoteContentKind =
  | 'plain'
  | 'rich'
  | 'checklist'
  | 'list'
  | 'table'
  | 'code'
  | 'link'
  | 'attachment'
  | 'math'
  | 'mixed'
  | 'empty'
  | 'unknown';

export interface InlineSegment {
  type: 'text' | 'bold' | 'italic' | 'code' | 'strike' | 'link';
  text: string;
  href?: string;
}

export interface NotePreviewChecklist {
  items: { text: string; checked: boolean }[];
  completed: number;
  total: number;
}

export interface NotePreviewTable {
  headers: string[];
  rows: string[][];
  extraRows: number;
}

export interface NotePreviewList {
  ordered: boolean;
  items: string[];
  extraItems: number;
}

export interface NotePreviewCode {
  language: string;
  lines: string[];
  truncated: boolean;
}

export interface NotePreviewLink {
  label: string;
  domain: string;
  url: string;
}

export interface NotePreviewModel {
  kind: NoteContentKind;
  displayTitle: string;
  excerptLines: InlineSegment[][];
  plainSummary: string;
  checklist?: NotePreviewChecklist;
  table?: NotePreviewTable;
  list?: NotePreviewList;
  code?: NotePreviewCode;
  links: NotePreviewLink[];
  attachments: NoteAttachmentMeta[];
  attachmentCount: number;
  isEmpty: boolean;
  isPrivate: boolean;
}

export interface CategoryAccent {
  name: string;
  dot: string;
  softBg: string;
  border: string;
  text: string;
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
    .replace(/&#39;/gi, "'");
}

function stripUnsafeHtmlTags(raw: string): string {
  if (!raw || !/[<>]/.test(raw)) return raw;
  return decodeHtmlEntities(
    raw
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|li|tr|h[1-6]|blockquote)>/gi, '\n')
      .replace(/<li[^>]*>/gi, '- ')
      .replace(/<t[dh][^>]*>/gi, ' ')
      .replace(/<[^>]+>/g, '')
  );
}

export function parseInlineSegments(line: string): InlineSegment[] {
  const cleaned = line
    .replace(/^#{1,6}\s+/, '')
    .replace(/^>\s?/, '')
    .trim();
  if (!cleaned) return [];

  const tokenRegex =
    /(!?\[([^\]]*)\]\(([^)]+)\)|`([^`]+)`|\*\*([^*]+)\*\*|__([^_]+)__|~~([^~]+)~~|\*([^*]+)\*|https?:\/\/[^\s<>)"]+)/g;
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
    } else if (match[5] !== undefined || match[6] !== undefined) {
      segments.push({ type: 'bold', text: match[5] ?? match[6] });
    } else if (match[7] !== undefined) {
      segments.push({ type: 'strike', text: match[7] });
    } else if (match[8] !== undefined) {
      segments.push({ type: 'italic', text: match[8] });
    } else if (token.startsWith('http://') || token.startsWith('https://')) {
      const safe = sanitizeExternalUrl(token);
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

function extractHostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

function extractLinksFromText(text: string): NotePreviewLink[] {
  const seen = new Set<string>();
  const links: NotePreviewLink[] = [];

  const mdLinkRegex = /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/gi;
  let m: RegExpExecArray | null;
  while ((m = mdLinkRegex.exec(text)) !== null) {
    const safe = sanitizeExternalUrl(m[2]);
    if (safe && !seen.has(safe)) {
      seen.add(safe);
      links.push({
        label: m[1].trim() || extractHostname(safe),
        domain: extractHostname(safe),
        url: safe,
      });
    }
  }

  const rawUrlRegex = /https?:\/\/[^\s<>)"]+/gi;
  while ((m = rawUrlRegex.exec(text)) !== null) {
    const safe = sanitizeExternalUrl(m[0]);
    if (safe && !seen.has(safe)) {
      seen.add(safe);
      links.push({
        label: extractHostname(safe),
        domain: extractHostname(safe),
        url: safe,
      });
    }
  }

  return links;
}

function extractChecklist(lines: string[]): NotePreviewChecklist | undefined {
  const checklistRegex = /^\s*(?:[-*•]\s+)?\[([ xX])\]\s+(.+)$/;
  const allItems: { text: string; checked: boolean }[] = [];
  for (const line of lines) {
    const m = checklistRegex.exec(line);
    if (m) {
      const cleaned = segmentsToPlainText(parseInlineSegments(m[2]));
      allItems.push({
        checked: m[1].toLowerCase() === 'x',
        text: cleaned || m[2].trim(),
      });
    }
  }
  if (allItems.length === 0) return undefined;
  const completed = allItems.filter((item) => item.checked).length;
  return {
    items: allItems.slice(0, 4),
    completed,
    total: allItems.length,
  };
}

function extractTable(lines: string[]): NotePreviewTable | undefined {
  for (let i = 0; i < lines.length - 1; i++) {
    const head = lines[i].trim();
    const sep = lines[i + 1].trim();
    if (head.startsWith('|') && /^\|?[\s:|-]+\|[\s:|-]*$/.test(sep) && sep.includes('-')) {
      const parseRow = (rowStr: string) =>
        rowStr
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => segmentsToPlainText(parseInlineSegments(c)));

      const headers = parseRow(head).filter(Boolean).slice(0, 3);
      if (headers.length === 0) continue;

      const bodyRows: string[][] = [];
      let j = i + 2;
      while (j < lines.length && lines[j].trim().startsWith('|')) {
        const parsed = parseRow(lines[j]).slice(0, headers.length);
        if (parsed.some(Boolean)) {
          bodyRows.push(parsed);
        }
        j++;
      }

      if (headers.length >= 1) {
        return {
          headers,
          rows: bodyRows.slice(0, 2),
          extraRows: Math.max(0, bodyRows.length - 2),
        };
      }
    }
  }
  return undefined;
}

function extractCodeBlock(rawContent: string): NotePreviewCode | undefined {
  const match = /```([a-zA-Z0-9_-]*)\r?\n([\s\S]*?)```/.exec(rawContent);
  if (!match) return undefined;
  const lang = (match[1] || 'code').trim();
  const rawLines = match[2].replace(/\r\n/g, '\n').split('\n');
  const trimmedLines = rawLines.filter((l, idx) => !(idx === rawLines.length - 1 && l === ''));
  return {
    language: lang,
    lines: trimmedLines.slice(0, 4),
    truncated: trimmedLines.length > 4,
  };
}

function extractList(lines: string[]): NotePreviewList | undefined {
  const bulletRegex = /^\s*[-*•]\s+(?!\[[ xX]\])(.+)$/;
  const orderedRegex = /^\s*\d+[.)]\s+(.+)$/;
  const items: string[] = [];
  let ordered = false;
  let started = false;

  for (const line of lines) {
    const oMatch = orderedRegex.exec(line);
    const bMatch = bulletRegex.exec(line);
    if (oMatch) {
      if (!started) ordered = true;
      started = true;
      items.push(segmentsToPlainText(parseInlineSegments(oMatch[1])));
    } else if (bMatch) {
      started = true;
      items.push(segmentsToPlainText(parseInlineSegments(bMatch[1])));
    } else if (started && line.trim() === '') {
      continue;
    } else if (started) {
      break;
    }
  }

  if (items.length < 2) return undefined;
  return {
    ordered,
    items: items.slice(0, 4),
    extraItems: Math.max(0, items.length - 4),
  };
}

export function getNoteDisplayTitle(note: Pick<Note, 'title' | 'content' | 'isPrivate'>): string {
  const rawTitle = (note.title || '').trim();
  if (rawTitle) return rawTitle;
  if (note.isPrivate) return 'Protected note';

  const normalized = stripUnsafeHtmlTags(note.content || '');
  const lines = normalized.split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (/^```/.test(trimmed)) continue;
    if (/^\|[\s:|-]+\|$/.test(trimmed)) continue;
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
    if (plain) return plain.slice(0, 96);
  }
  return 'Untitled note';
}

export function resolveNotePreview(note: Note): NotePreviewModel {
  const attachments = Array.isArray(note.attachments) ? note.attachments : [];
  const attachmentCount = attachments.length;
  const displayTitle = getNoteDisplayTitle(note);

  if (note.isPrivate) {
    return {
      kind: 'unknown',
      displayTitle,
      excerptLines: [],
      plainSummary: 'Private note — open to view details',
      links: [],
      attachments,
      attachmentCount,
      isEmpty: false,
      isPrivate: true,
    };
  }

  const rawContent = note.content || '';
  const cleanedRaw = stripUnsafeHtmlTags(rawContent.replace(/\r\n/g, '\n'));
  const lines = cleanedRaw.split('\n');

  if (!cleanedRaw.trim() && attachmentCount === 0) {
    return {
      kind: 'empty',
      displayTitle,
      excerptLines: [],
      plainSummary: '',
      links: [],
      attachments: [],
      attachmentCount: 0,
      isEmpty: true,
      isPrivate: false,
    };
  }

  if (!cleanedRaw.trim() && attachmentCount > 0) {
    return {
      kind: 'attachment',
      displayTitle,
      excerptLines: [],
      plainSummary: attachments.map((a) => a.name).join(', '),
      links: [],
      attachments,
      attachmentCount,
      isEmpty: false,
      isPrivate: false,
    };
  }

  const checklist = extractChecklist(lines);
  const table = extractTable(lines);
  const code = extractCodeBlock(cleanedRaw);
  const list = checklist ? undefined : extractList(lines);
  const links = extractLinksFromText(cleanedRaw);
  const hasMath = /\$\$[\s\S]+?\$\$|\$[^$\n]+\$/.test(cleanedRaw);
  const hasRichFormatting =
    /(^#{1,6}\s+|\*\*[^*]+\*\*|~~[^~]+~~|^>\s|`[^`]+`)/m.test(cleanedRaw);

  // Build readable prose/excerpt lines stripping code blocks and table separator noise
  const contentWithoutCode = cleanedRaw.replace(/```[\s\S]*?```/g, '');
  const proseLines: InlineSegment[][] = [];
  for (const line of contentWithoutCode.split('\n')) {
    const t = line.trim();
    if (!t) continue;
    if (/^\|?[\s:|-]+\|$/.test(t) && t.includes('-')) continue;
    if (t.startsWith('|')) continue;
    if (/^\s*(?:[-*•]\s+)?\[([ xX])\]\s+/.test(t)) continue;
    if (list && (/^\s*[-*•]\s+/.test(t) || /^\s*\d+[.)]\s+/.test(t))) continue;
    if (/^[-*_]{3,}$/.test(t)) continue;
    const strippedBullet = t.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '');
    const parsed = parseInlineSegments(strippedBullet);
    if (parsed.length > 0 && segmentsToPlainText(parsed)) {
      proseLines.push(parsed);
    }
    if (proseLines.length >= 4) break;
  }

  let kind: NoteContentKind = 'plain';
  const structuredCount =
    (checklist ? 1 : 0) +
    (table ? 1 : 0) +
    (code ? 1 : 0) +
    (list ? 1 : 0);

  if (table && (structuredCount === 1 || proseLines.length <= 1)) {
    kind = 'table';
  } else if (checklist && structuredCount === 1 && proseLines.length <= 1) {
    kind = 'checklist';
  } else if (code && structuredCount === 1 && proseLines.length <= 1) {
    kind = 'code';
  } else if (list && structuredCount === 1 && proseLines.length <= 1) {
    kind = 'list';
  } else if (structuredCount > 1 || (structuredCount === 1 && proseLines.length > 1)) {
    kind = 'mixed';
  } else if (links.length > 0 && proseLines.length <= 1 && !hasRichFormatting) {
    kind = 'link';
  } else if (hasMath && proseLines.length <= 2) {
    kind = 'math';
  } else if (hasRichFormatting) {
    kind = 'rich';
  } else {
    kind = 'plain';
  }

  const plainSummary = proseLines.map(segmentsToPlainText).filter(Boolean).join(' ');

  return {
    kind,
    displayTitle,
    excerptLines: proseLines,
    plainSummary,
    checklist,
    table,
    list,
    code,
    links,
    attachments,
    attachmentCount,
    isEmpty: false,
    isPrivate: false,
  };
}

export function getNoteSearchableText(note: Note): string {
  const parts: string[] = [note.title || '', note.category || 'Uncategorized'];
  if (Array.isArray(note.tags)) {
    parts.push(...note.tags);
  }
  if (!note.isPrivate) {
    parts.push(note.content || '');
    const links = extractLinksFromText(note.content || '');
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

export function matchesNoteSearch(note: Note, rawQuery: string): boolean {
  const trimmed = rawQuery.trim().toLowerCase();
  if (!trimmed) return true;
  const keywords = trimmed.split(/\s+/).filter(Boolean);
  if (keywords.length === 0) return true;
  const searchable = getNoteSearchableText(note);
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
    isPinned: false,
    isArchived: false,
    isDeleted: false,
    tags: note.tags ? [...note.tags] : undefined,
    attachments: note.attachments ? note.attachments.map((att) => ({ ...att })) : undefined,
    isPrivate: note.isPrivate,
  };
}
