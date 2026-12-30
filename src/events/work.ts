import type { Participation } from './model';
import { sanitizeExternalUrl } from '../utils/urlSanitizer';
export const uid = () => crypto.randomUUID() as string;
export type Fields = Record<string, string>;
export type Version = {
  id: string;
  name: string;
  ext: string;
  size: number;
  hash: string;
  at: string;
  by: string;
  note: string;
  vault: string;
  pages?: number;
  slides?: number;
  words?: number;
};
export type Attachment = {
  name: string;
  versions: Version[];
  current: string;
  final?: string;
  folder?: string;
};
export type Member = Fields & { id: string; name: string };
export const formats: Fields = {
  'Pitch deck': 'pptx,ppt,pdf',
  'Demo video': 'mp4,webm,mov',
  'Source code ZIP': 'zip',
  'Payment proof': 'pdf,png,jpg,jpeg,webp',
  'Project report': 'pdf,doc,docx',
  'Research paper': 'pdf,doc,docx',
};
export const kinds = [
  'Team registration',
  'Registration confirmation',
  'Abstract',
  'Pitch deck',
  'Problem statement document',
  'Prototype link',
  'GitHub repository',
  'Demo video',
  'Project report',
  'Research paper',
  'Google Drive link',
  'Source code ZIP',
  'Payment proof',
  'Faculty permission',
  'Team member details',
  'Custom document',
  'Custom URL',
  'Custom text',
  'Custom confirmation',
];
export const states = [
  'Missing',
  'In progress',
  'Attached',
  'Needs review',
  'Ready',
  'Submitted',
  'Confirmed',
  'Not applicable',
];
export function item(kind = 'Custom document', name = kind) {
  return {
    id: uid(),
    kind,
    name,
    milestone: '',
    required: true,
    status: 'Missing',
    description: '',
    format: formats[kind] || '',
    mb: '',
    pages: '',
    slides: '',
    words: '',
    date: '',
    member: '',
    notes: '',
    url: '',
    text: '',
    received: false,
  };
}
export type Item = ReturnType<typeof item>;
export type Snapshot = {
  event: string;
  round: string;
  at: string;
  portal: string;
  proof: Fields;
  items: Item[];
  versions: Record<string, Version>;
};
export function round(name = 'Round 1') {
  return {
    id: uid(),
    name,
    date: '',
    archived: false,
    portal: '',
    instructions: '',
    needsInstructions: false,
    needsDate: false,
    items: [] as Item[],
    proof: {} as Fields,
    history: [] as Snapshot[],
  };
}
export type Round = ReturnType<typeof round>;
export const packing = [
  'Laptop',
  'Charger',
  'Identity card',
  'Power bank',
  'Required hardware',
  'Permission letter',
  'Printed documents',
  'Travel tickets',
];
export const closure = [
  'Results recorded',
  'Certificate received',
  'Reimbursement completed',
  'Expenses settled',
  'Feedback saved',
  'Important documents archived',
];
export type Work = {
  rounds: Round[];
  files: Record<string, Attachment>;
  people: Member[];
  pack: { name: string; done: boolean }[];
  closed: string[];
  selected: string[];
  info: Fields;
};
export function workspace(e: Participation): Work {
  return (
    e.work || {
      rounds: [],
      files: {},
      people: e.members
        .split('\n')
        .filter((v) => v.trim())
        .map((name, i) => ({ id: 'person-' + i, name })),
      pack: packing.map((name) => ({ name, done: false })),
      closed: [],
      selected: [],
      info: {},
    }
  );
}
export function current(a?: Attachment) {
  return a?.versions.find((v) => v.id === a.current);
}
export const validUrl = (url: string) => {
  const href = sanitizeExternalUrl(url);
  if (!href) return '';
  const u = new URL(href);
  return u.username || u.password ? '' : href;
};
export const urlKind = (k: string) => /link|repository|URL/i.test(k);
export const confirmKind = (k: string) => /confirmation|Team registration/i.test(k);
export function issues(w: Work, r: Round, i: Item) {
  const errors: string[] = [];
  const f = current(w.files[i.id]);
  if (!i.required && i.status === 'Not applicable') return errors;
  if (i.status === 'Not applicable') errors.push('Required item cannot be skipped.');
  if (urlKind(i.kind)) {
    if (!validUrl(i.url)) errors.push('Add a valid URL.');
  } else if (confirmKind(i.kind)) {
    if (i.status !== 'Confirmed') errors.push('Confirm ' + i.name + '.');
  } else if (i.kind === 'Team member details') {
    if (!w.people.length || w.people.some((m) => !m.name.trim())) errors.push('Add team details.');
  } else if (i.kind === 'Custom text') {
    if (!i.text.trim()) errors.push('Enter text.');
  } else if (
    !f &&
    !(i.kind === 'Abstract' && i.text.trim()) &&
    !(i.kind === 'Demo video' && validUrl(i.url))
  )
    errors.push('Missing ' + i.name + '.');
  if (i.url && !validUrl(i.url)) errors.push('Invalid URL.');
  if (i.member && !i.received) errors.push('Waiting for teammate.');
  if (f) {
    if (
      i.format &&
      !i.format
        .toLowerCase()
        .split(/[\s,;/]+/)
        .map((x) => x.replace(/^\./, ''))
        .includes(f.ext)
    )
      errors.push('Expected ' + i.format + '.');
    if (+i.mb && f.size > +i.mb * 1048576) errors.push('Exceeds ' + i.mb + ' MB.');
    if (r.items.some((other) => other !== i && current(w.files[other.id])?.hash === f.hash))
      errors.push('Duplicate attachment.');
  }
  for (const key of ['slides', 'pages', 'words'] as const) {
    const n =
      key === 'words' && !f && i.text.trim()
        ? i.text.trim().split(/\s+/).length
        : key === 'slides' && f?.ext === 'pdf'
          ? f.pages
          : f?.[key];
    if (+i[key] && (n === undefined || n > +i[key]))
      errors.push(
        n === undefined
          ? 'Cannot verify ' + key + '.'
          : n + ' ' + key + ' exceeds limit of ' + i[key] + '.',
      );
  }
  if (!errors.length && i.status === 'Missing' && !f) errors.push('Review and set a status.');
  if (['Needs review', 'In progress'].includes(i.status)) errors.push(i.status);
  return errors;
}
export function readiness(w: Work, r: Round) {
  const problems = r.items.filter((i) => i.required).flatMap((i) => issues(w, r, i));
  if (!r.items.length) problems.push('Add requirements.');
  if (r.needsDate && !r.date) problems.push('Add deadline.');
  if (r.needsInstructions && !r.instructions.trim()) problems.push('Add submission instructions.');
  return problems;
}
export function snapshot(e: Participation, w: Work, r: Round): Snapshot {
  const versions: Record<string, Version> = {};
  for (const id of [...r.items.map((i) => i.id), r.id]) {
    const slot = w.files[id];
    const v = slot?.versions.find((x) => x.id === slot.final) || current(slot);
    if (v) versions[id] = v;
  }
  return structuredClone({
    event: e.name,
    round: r.name,
    portal: r.portal || e.submissionLink,
    at: new Date().toISOString(),
    proof: r.proof,
    items: r.items,
    versions,
  });
}
export function pending(e: Participation) {
  const w = workspace(e);
  return w.rounds.filter((r) => !r.archived && !r.history.length);
}
export function suggestion(e: Participation) {
  const r = round();
  const seen = new Set<string>();
  for (const m of e.milestones.filter(
    (x) =>
      !x.done &&
      (x.required ||
        ['PPT', 'Abstract', 'Demo video', 'Submission', 'Registration'].includes(x.kind)),
  )) {
    const kind =
      (
        {
          PPT: 'Pitch deck',
          Registration: 'Registration confirmation',
          Abstract: 'Abstract',
          'Demo video': 'Demo video',
        } as Fields
      )[m.kind] || 'Custom document';
    const i = item(kind, m.title || kind);
    i.date = m.date;
    i.milestone = m.id;
    r.items.push(i);
    seen.add(kind);
  }
  const text = [e.extra?.requirements, e.extra?.filesNeeded, e.extra?.ppt].join(' ');
  for (const [re, kind] of [
    [/ppt|pitch deck/i, 'Pitch deck'],
    [/video/i, 'Demo video'],
    [/abstract/i, 'Abstract'],
    [/github/i, 'GitHub repository'],
    [/report/i, 'Project report'],
  ] as const)
    if (re.test(text) && !seen.has(kind)) r.items.push(item(kind));
  if (text.trim() && !r.items.length) r.items.push(item('Custom document', 'Submission document'));
  for (const i of r.items) {
    i.description = text.trim();
    if (i.kind === 'Pitch deck') i.slides = e.extra?.slides?.match(/\d+/)?.[0] || '';
    if (i.kind === 'Abstract') i.words = e.extra?.words?.match(/\d+/)?.[0] || '';
  }
  r.instructions = text.trim();
  r.portal = e.submissionLink;
  return r;
}
